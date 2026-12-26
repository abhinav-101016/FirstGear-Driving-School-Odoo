'use strict';

const crypto = require('node:crypto');
const {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  LockedError,
  NotFoundError,
  UnauthorizedError,
} = require('../../utils/errors');
const { EVENT_TYPES } = require('../../events/eventBus');
const { resolveDocumentStoragePath } = require('../../utils/cloudinary');
const { ROLES, ALL_ROLES, LEARNER_REQUIRED_DOC_TYPES } = require('./constants');
const {
  hashPassword,
  verifyPassword,
  getDummyPasswordHash,
  generateTempPassword,
  generateOpaqueToken,
  hashToken,
  generateLoginId,
  signJwt,
} = require('./crypto');
const {
  normalizeEmail,
  normalizePhone,
  normalizeFullName,
  normalizeLoginId,
  validatePasswordStrength,
  requireContact,
  validateSeedStaffRole,
  validateRelationship,
  validateUuid,
  validateDocument,
  validateSignupDocuments,
} = require('./validators');

function sanitizeUser(user, extras = {}) {
  if (!user) return null;
  const safe = {
    id: user.id,
    loginId: user.loginId,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    profileComplete: user.profileComplete,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
  return { ...safe, ...extras };
}

class AuthService {
  constructor({ repository, eventBus, config }) {
    this.repo = repository;
    this.eventBus = eventBus;
    this.config = config;
    this._subscriptions = [];
  }

  /**
   * Subscribe to cross-module events owned by Onboarding (Flow B).
   * Strictly schema-isolated: Auth never reads Onboarding tables directly.
   */
  registerEventListeners() {
    const unsub = this.eventBus.subscribe(
      EVENT_TYPES.INSTRUCTOR_PASSED,
      async (event) => {
        await this.handleInstructorPassed(event);
      },
      { name: 'auth:onInstructorPassed' }
    );
    this._subscriptions.push(unsub);
  }

  _emit(eventType, payload, meta = {}) {
    if (!this.eventBus) return null;
    return this.eventBus.publish(eventType, payload, { meta });
  }

  async _getParentLinkClaims(user) {
    if (user.role !== ROLES.PARENT) {
      return {};
    }
    const links = await this.repo.findLinksByParent(user.id);
    if (links.length === 0) {
      return {};
    }
    const primary = links.find((l) => l.isPrimary) || links[0];
    return {
      linkedLearnerId: primary.childUserId,
      linkedLearnerIds: links.map((l) => l.childUserId),
    };
  }

  async _issueTokenPair(user, { familyId = null, userAgent = null, ipAddress = null } = {}) {
    const linkClaims = await this._getParentLinkClaims(user);

    const jwtPayload = {
      sub: user.id,
      userId: user.id,
      role: user.role,
      ...linkClaims,
      mustChangePassword: user.mustChangePassword,
      profileComplete: user.profileComplete,
      tokenVersion: user.tokenVersion,
    };

    const accessToken = signJwt(jwtPayload, {
      secret: this.config.jwtSecret,
      issuer: this.config.jwtIssuer,
      audience: this.config.jwtAudience,
      ttlSec: this.config.accessTokenTtlSec,
    });

    const rawRefreshToken = generateOpaqueToken(48);
    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlSec * 1000).toISOString();

    const storedRefresh = await this.repo.createRefreshToken({
      userId: user.id,
      tokenHash: hashToken(rawRefreshToken),
      familyId: familyId || crypto.randomUUID(),
      expiresAt,
      userAgent,
      ipAddress,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.accessTokenTtlSec,
      refreshTokenId: storedRefresh.id,
      user: sanitizeUser(user, linkClaims),
    };
  }

  // --- Bootstrap / Admin Seeding ---

  async seedAdmin({ email, phone, fullName, password, loginId = 'FG-ADMIN-001' }) {
    const normalizedEmail = normalizeEmail(email);
    const normalizedPhone = normalizePhone(phone);
    requireContact(normalizedEmail, normalizedPhone, 'Admin account');
    const cleanName = normalizeFullName(fullName, 'Admin name');
    validatePasswordStrength(password, 'Admin password');

    const existing = await this.repo.findUserByIdentifier(normalizedEmail || normalizedPhone || loginId);
    if (existing) {
      return sanitizeUser(existing);
    }

    const passwordHash = await hashPassword(password);
    const user = await this.repo.createUser({
      loginId: normalizeLoginId(loginId) || generateLoginId('FG-ADM'),
      email: normalizedEmail,
      phone: normalizedPhone,
      fullName: cleanName,
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
      mustChangePassword: false,
      profileComplete: true,
    });
    return sanitizeUser(user);
  }

  async seedStaff({ actor, role, email, phone, fullName, password = null }) {
    const staffRole = validateSeedStaffRole(role);
    const normalizedEmail = normalizeEmail(email);
    const normalizedPhone = normalizePhone(phone);
    requireContact(normalizedEmail, normalizedPhone, 'Staff account');
    const cleanName = normalizeFullName(fullName, 'Staff name');

    const tempPassword = password
      ? validatePasswordStrength(password, 'Temporary password')
      : generateTempPassword(14);
    const passwordHash = await hashPassword(tempPassword);
    const prefix =
      staffRole === ROLES.FIELD_STAFF
        ? 'FG-FLD'
        : staffRole === ROLES.FLEET_STAFF
          ? 'FG-FLT'
          : 'FG-OFF';

    const user = await this.repo.createUser({
      loginId: generateLoginId(prefix),
      email: normalizedEmail,
      phone: normalizedPhone,
      fullName: cleanName,
      passwordHash,
      role: staffRole,
      isActive: true,
      mustChangePassword: true,
      profileComplete: true,
      createdBy: actor?.userId || null,
    });

    this._emit(
      EVENT_TYPES.STAFF_CREDENTIALS_CREATED,
      {
        userId: user.id,
        loginId: user.loginId,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
        temporaryPassword: tempPassword,
        mustChangePassword: true,
      },
      { actorId: actor?.userId || null }
    );

    return {
      user: sanitizeUser(user),
      temporaryPassword: tempPassword,
    };
  }

  // --- Authentication Flows ---

  async login({ identifier, email, phone, loginId, password, userAgent = null, ipAddress = null }) {
    const lookup = normalizeLoginId(identifier || email || phone || loginId);
    if (!lookup || typeof password !== 'string' || password.length === 0) {
      throw new BadRequestError('Login identifier and password are required', 'MISSING_CREDENTIALS');
    }

    const user = await this.repo.findUserByIdentifier(lookup);

    if (!user) {
      // Mitigate timing-based user enumeration
      await verifyPassword(password, await getDummyPasswordHash());
      this._emit(EVENT_TYPES.LOGIN_FAILED, { identifier: lookup, reason: 'USER_NOT_FOUND' }, { ipAddress });
      throw new UnauthorizedError('Invalid credentials', 'INVALID_CREDENTIALS');
    }

    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      this._emit(
        EVENT_TYPES.LOGIN_FAILED,
        { userId: user.id, reason: 'ACCOUNT_LOCKED', lockedUntil: user.lockedUntil },
        { ipAddress }
      );
      throw new LockedError(
        `Account temporarily locked due to repeated failed attempts. Try again after ${user.lockedUntil}`,
        'ACCOUNT_LOCKED',
        { lockedUntil: user.lockedUntil }
      );
    }

    const passwordValid = await verifyPassword(password, user.passwordHash);
    if (!passwordValid) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= this.config.maxLoginAttempts;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + this.config.lockoutDurationSec * 1000).toISOString()
        : null;

      await this.repo.updateUser(user.id, {
        failedLoginAttempts: shouldLock ? 0 : nextAttempts,
        lockedUntil,
      });

      this._emit(
        shouldLock ? EVENT_TYPES.ACCOUNT_LOCKED : EVENT_TYPES.LOGIN_FAILED,
        { userId: user.id, role: user.role, attempts: nextAttempts, lockedUntil, reason: 'BAD_PASSWORD' },
        { ipAddress }
      );

      if (shouldLock) {
        throw new LockedError(
          'Account temporarily locked due to repeated failed login attempts',
          'ACCOUNT_LOCKED',
          { lockedUntil }
        );
      }
      throw new UnauthorizedError('Invalid credentials', 'INVALID_CREDENTIALS');
    }

    if (!user.isActive) {
      this._emit(EVENT_TYPES.LOGIN_FAILED, { userId: user.id, reason: 'ACCOUNT_DISABLED' }, { ipAddress });
      throw new ForbiddenError('Account is deactivated. Please contact FirstGear administration.', 'ACCOUNT_DISABLED');
    }

    const updated = await this.repo.updateUser(user.id, {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date().toISOString(),
    });

    const tokens = await this._issueTokenPair(updated, { userAgent, ipAddress });

    this._emit(
      EVENT_TYPES.LOGIN_SUCCESS,
      { userId: updated.id, role: updated.role, mustChangePassword: updated.mustChangePassword },
      { ipAddress }
    );

    return tokens;
  }

  async refresh({ refreshToken, userAgent = null, ipAddress = null }) {
    if (typeof refreshToken !== 'string' || !refreshToken.trim()) {
      throw new BadRequestError('Refresh token is required', 'MISSING_REFRESH_TOKEN');
    }

    const tokenHash = hashToken(refreshToken.trim());
    const stored = await this.repo.findRefreshTokenByHash(tokenHash);
    if (!stored) {
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    // Reuse detection: a previously revoked token was replayed! Revoke the entire family.
    if (stored.revokedAt) {
      await this.repo.revokeTokenFamily(stored.familyId);
      const user = await this.repo.findUserById(stored.userId);
      if (user) {
        await this.repo.updateUser(user.id, { tokenVersion: user.tokenVersion + 1 });
      }
      this._emit(
        EVENT_TYPES.REFRESH_TOKEN_REUSE_DETECTED,
        { userId: stored.userId, familyId: stored.familyId, tokenId: stored.id },
        { ipAddress }
      );
      throw new UnauthorizedError(
        'Refresh token reuse detected. All sessions in this family have been revoked.',
        'REFRESH_TOKEN_REUSED'
      );
    }

    if (new Date(stored.expiresAt).getTime() <= Date.now()) {
      await this.repo.revokeRefreshToken(stored.id);
      throw new UnauthorizedError('Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
    }

    const user = await this.repo.findUserById(stored.userId);
    if (!user || !user.isActive) {
      await this.repo.revokeTokenFamily(stored.familyId);
      throw new ForbiddenError('Account is inactive or unavailable', 'ACCOUNT_DISABLED');
    }

    return this.repo.withTransaction(async () => {
      const pair = await this._issueTokenPair(user, {
        familyId: stored.familyId,
        userAgent,
        ipAddress,
      });
      await this.repo.revokeRefreshToken(stored.id, pair.refreshTokenId);
      return pair;
    });
  }

  async logout({ refreshToken, actor = null }) {
    if (refreshToken && typeof refreshToken === 'string') {
      const stored = await this.repo.findRefreshTokenByHash(hashToken(refreshToken.trim()));
      if (stored) {
        await this.repo.revokeRefreshToken(stored.id);
      }
    }
    this._emit(EVENT_TYPES.LOGOUT, { userId: actor?.userId || null });
    return { loggedOut: true };
  }

  async logoutAll({ userId }) {
    const user = await this.repo.findUserById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    await this.repo.withTransaction(async (tx) => {
      await tx.revokeAllUserRefreshTokens(user.id);
      await tx.updateUser(user.id, { tokenVersion: user.tokenVersion + 1 });
    });

    this._emit(EVENT_TYPES.LOGOUT_ALL, { userId: user.id });
    return { loggedOutAll: true };
  }

  async getMe(userId) {
    const user = await this.repo.findUserById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    const extras = {};
    if (user.role === ROLES.PARENT) {
      const links = await this.repo.findLinksByParent(user.id);
      extras.linkedLearnerId = links.find((l) => l.isPrimary)?.childUserId || links[0]?.childUserId || undefined;
      extras.linkedLearnerIds = links.map((l) => l.childUserId);
    } else if (user.role === ROLES.CHILD) {
      const links = await this.repo.findLinksByChild(user.id);
      extras.linkedParentIds = links.map((l) => l.parentUserId);
    }
    return sanitizeUser(user, extras);
  }

  async changePassword({ userId, currentPassword, newPassword, userAgent = null, ipAddress = null }) {
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw new BadRequestError('Current password is required', 'MISSING_PASSWORD');
    }
    validatePasswordStrength(newPassword, 'New password');
    if (currentPassword === newPassword) {
      throw new BadRequestError('New password must be different from current password', 'PASSWORD_UNCHANGED');
    }

    const user = await this.repo.findUserById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const matches = await verifyPassword(currentPassword, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
    }

    const newHash = await hashPassword(newPassword);
    const result = await this.repo.withTransaction(async (tx) => {
      await tx.revokeAllUserRefreshTokens(user.id);
      const updated = await tx.updateUser(user.id, {
        passwordHash: newHash,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: user.tokenVersion + 1,
      });
      return this._issueTokenPair(updated, { userAgent, ipAddress });
    });

    this._emit(EVENT_TYPES.PASSWORD_CHANGED, { userId: user.id, role: user.role }, { ipAddress });
    return result;
  }

  async forgotPassword({ identifier, email, phone, loginId }) {
    const lookup = normalizeLoginId(identifier || email || phone || loginId);
    if (!lookup) {
      throw new BadRequestError('Email, phone, or loginId is required', 'MISSING_IDENTIFIER');
    }

    const user = await this.repo.findUserByIdentifier(lookup);
    if (user && user.isActive) {
      const rawResetToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + this.config.passwordResetTtlSec * 1000).toISOString();

      await this.repo.withTransaction(async (tx) => {
        await tx.invalidateUserResetTokens(user.id);
        await tx.createPasswordResetToken({
          userId: user.id,
          tokenHash: hashToken(rawResetToken),
          expiresAt,
        });
      });

      this._emit(EVENT_TYPES.PASSWORD_RESET_REQUESTED, {
        userId: user.id,
        email: user.email,
        phone: user.phone,
        loginId: user.loginId,
        resetToken: rawResetToken,
        expiresAt,
      });
    }

    // Always return the same generic response to prevent user enumeration
    return {
      message: 'If an active account matches that identifier, a password reset instruction has been sent.',
    };
  }

  async resetPassword({ token, newPassword, ipAddress = null }) {
    if (typeof token !== 'string' || !token.trim()) {
      throw new BadRequestError('Reset token is required', 'MISSING_RESET_TOKEN');
    }
    validatePasswordStrength(newPassword, 'New password');

    const stored = await this.repo.findPasswordResetTokenByHash(hashToken(token.trim()));
    if (!stored || stored.usedAt) {
      throw new BadRequestError('Invalid or already used password reset token', 'INVALID_RESET_TOKEN');
    }
    if (new Date(stored.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestError('Password reset token has expired', 'RESET_TOKEN_EXPIRED');
    }

    const user = await this.repo.findUserById(stored.userId);
    if (!user || !user.isActive) {
      throw new ForbiddenError('Account is inactive or unavailable', 'ACCOUNT_DISABLED');
    }

    const newHash = await hashPassword(newPassword);
    await this.repo.withTransaction(async (tx) => {
      await tx.markPasswordResetTokenUsed(stored.id);
      await tx.invalidateUserResetTokens(user.id);
      await tx.revokeAllUserRefreshTokens(user.id);
      await tx.updateUser(user.id, {
        passwordHash: newHash,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: user.tokenVersion + 1,
      });
    });

    this._emit(EVENT_TYPES.PASSWORD_RESET_COMPLETED, { userId: user.id, role: user.role }, { ipAddress });
    return { reset: true, message: 'Password updated successfully. Please log in with your new password.' };
  }

  // --- Flow C: Learner Registration (Track A: SELF, Track B: PARENT + CHILD) ---

  async registerSelf(input, { actor = null, userAgent = null, ipAddress = null } = {}) {
    // Strictly ignore any client-supplied role (prevents privilege escalation / mass assignment)
    const email = normalizeEmail(input.email);
    const phone = normalizePhone(input.phone);
    requireContact(email, phone, 'Learner account');
    const fullName = normalizeFullName(input.fullName, 'Learner name');
    validatePasswordStrength(input.password, 'Password');
    const validatedDocs = validateSignupDocuments(input.documents, {
      requiredTypes: LEARNER_REQUIRED_DOC_TYPES,
      label: 'Self learner signup',
    });

    const passwordHash = await hashPassword(input.password);
    const { user, documents } = await this.repo.withTransaction(async (tx) => {
      const createdUser = await tx.createUser({
        loginId: generateLoginId('FG-LRN'),
        email,
        phone,
        fullName,
        passwordHash,
        role: ROLES.SELF,
        isActive: true,
        mustChangePassword: false,
        profileComplete: true,
        createdBy: actor?.userId || null,
      });

      const rawDocs = Array.isArray(input.documents) ? input.documents : [];
      const savedDocs = [];
      for (let i = 0; i < validatedDocs.length; i += 1) {
        const doc = validatedDocs[i];
        const storagePath = await resolveDocumentStoragePath({
          rawDoc: rawDocs[i] || null,
          validatedDoc: doc,
          userId: createdUser.id,
        });
        const stored = await tx.upsertUserDocument({
          userId: createdUser.id,
          ...doc,
          storagePath,
          uploadedBy: actor?.userId || createdUser.id,
        });
        savedDocs.push(stored);
      }

      return { user: createdUser, documents: savedDocs };
    });

    this._emit(
      EVENT_TYPES.LEARNER_SELF_REGISTERED,
      {
        userId: user.id,
        loginId: user.loginId,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        documentsCount: documents.length,
      },
      { actorId: actor?.userId || user.id, ipAddress }
    );

    const tokens = actor ? null : await this._issueTokenPair(user, { userAgent, ipAddress });
    return {
      user: sanitizeUser(user),
      documents,
      ...(tokens ? { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, tokenType: 'Bearer', expiresIn: tokens.expiresIn } : {}),
    };
  }

  async registerParentChild(input, { actor = null, userAgent = null, ipAddress = null } = {}) {
    // Step 1 (Mandatory): Parent details
    if (!input || typeof input.parent !== 'object' || input.parent === null) {
      throw new BadRequestError('Step 1 (parent details) is mandatory for parent-child enrollment', 'PARENT_DETAILS_REQUIRED');
    }
    // Step 2: Child details
    if (typeof input.child !== 'object' || input.child === null) {
      throw new BadRequestError('Step 2 (child details) is required for parent-child enrollment', 'CHILD_DETAILS_REQUIRED');
    }

    const parentEmail = normalizeEmail(input.parent.email);
    const parentPhone = normalizePhone(input.parent.phone);
    requireContact(parentEmail, parentPhone, 'Parent account');
    const parentName = normalizeFullName(input.parent.fullName, 'Parent name');
    const parentPassword = validatePasswordStrength(input.parent.password, 'Parent password');

    const childEmail = normalizeEmail(input.child.email);
    const childPhone = normalizePhone(input.child.phone);
    requireContact(childEmail, childPhone, 'Child account');
    const childName = normalizeFullName(input.child.fullName, 'Child name');
    const childPassword = validatePasswordStrength(input.child.password, 'Child password');
    const childDocs = validateSignupDocuments(input.child.documents ?? input.documents, {
      requiredTypes: LEARNER_REQUIRED_DOC_TYPES,
      label: 'Child learner signup',
    });

    const relationship = validateRelationship(input.relationship || input.parent.relationship);

    if (parentEmail && childEmail && parentEmail === childEmail) {
      throw new BadRequestError('Parent and child must use separate email addresses', 'DUPLICATE_PARENT_CHILD_CONTACT');
    }
    if (parentPhone && childPhone && parentPhone === childPhone) {
      throw new BadRequestError('Parent and child must use separate phone numbers', 'DUPLICATE_PARENT_CHILD_CONTACT');
    }

    const [parentHash, childHash] = await Promise.all([
      hashPassword(parentPassword),
      hashPassword(childPassword),
    ]);

    // Atomic transaction: if child creation or linking fails, parent row is rolled back!
    const created = await this.repo.withTransaction(async (tx) => {
      const parentUser = await tx.createUser({
        loginId: generateLoginId('FG-PAR'),
        email: parentEmail,
        phone: parentPhone,
        fullName: parentName,
        passwordHash: parentHash,
        role: ROLES.PARENT,
        isActive: true,
        mustChangePassword: false,
        profileComplete: true,
        createdBy: actor?.userId || null,
      });

      const childUser = await tx.createUser({
        loginId: generateLoginId('FG-CHD'),
        email: childEmail,
        phone: childPhone,
        fullName: childName,
        passwordHash: childHash,
        role: ROLES.CHILD,
        isActive: true,
        mustChangePassword: false,
        profileComplete: true,
        createdBy: actor?.userId || parentUser.id,
      });

      const link = await tx.createParentChildLink({
        parentUserId: parentUser.id,
        childUserId: childUser.id,
        relationship,
        isPrimary: true,
        createdBy: actor?.userId || null,
      });

      const rawChildDocs = Array.isArray(input.child.documents ?? input.documents)
        ? (input.child.documents ?? input.documents)
        : [];
      const savedDocs = [];
      for (let i = 0; i < childDocs.length; i += 1) {
        const doc = childDocs[i];
        const storagePath = await resolveDocumentStoragePath({
          rawDoc: rawChildDocs[i] || null,
          validatedDoc: doc,
          userId: childUser.id,
        });
        const stored = await tx.upsertUserDocument({
          userId: childUser.id,
          ...doc,
          storagePath,
          uploadedBy: actor?.userId || parentUser.id,
        });
        savedDocs.push(stored);
      }

      return { parentUser, childUser, link, documents: savedDocs };
    });

    this._emit(
      EVENT_TYPES.PARENT_CHILD_REGISTERED,
      {
        parentUserId: created.parentUser.id,
        childUserId: created.childUser.id,
        linkId: created.link.id,
        relationship: created.link.relationship,
        documentsCount: created.documents.length,
      },
      { actorId: actor?.userId || created.parentUser.id, ipAddress }
    );

    const parentTokens = actor
      ? null
      : await this._issueTokenPair(created.parentUser, { userAgent, ipAddress });

    return {
      parent: sanitizeUser(created.parentUser, {
        linkedLearnerId: created.childUser.id,
        linkedLearnerIds: [created.childUser.id],
      }),
      child: sanitizeUser(created.childUser, {
        linkedParentIds: [created.parentUser.id],
      }),
      link: created.link,
      documents: created.documents,
      ...(parentTokens
        ? {
            parentAuth: {
              accessToken: parentTokens.accessToken,
              refreshToken: parentTokens.refreshToken,
              tokenType: 'Bearer',
              expiresIn: parentTokens.expiresIn,
            },
          }
        : {}),
    };
  }

  // --- Parent-Child Linking ---

  async linkParentChild({ parentUserId, childUserId, relationship, isPrimary = true, actor }) {
    const pId = validateUuid(parentUserId, 'parentUserId');
    const cId = validateUuid(childUserId, 'childUserId');
    const rel = validateRelationship(relationship);

    if (pId === cId) {
      throw new BadRequestError('Cannot link an account to itself', 'SELF_LINK_NOT_ALLOWED');
    }

    const [parent, child] = await Promise.all([
      this.repo.findUserById(pId),
      this.repo.findUserById(cId),
    ]);

    if (!parent) throw new NotFoundError('Parent user not found', 'PARENT_NOT_FOUND');
    if (!child) throw new NotFoundError('Child user not found', 'CHILD_NOT_FOUND');
    if (parent.role !== ROLES.PARENT) {
      throw new BadRequestError('parentUserId must belong to a user with role PARENT', 'INVALID_PARENT_ROLE');
    }
    if (child.role !== ROLES.CHILD) {
      throw new BadRequestError('childUserId must belong to a user with role CHILD', 'INVALID_CHILD_ROLE');
    }

    const link = await this.repo.createParentChildLink({
      parentUserId: parent.id,
      childUserId: child.id,
      relationship: rel,
      isPrimary: Boolean(isPrimary),
      createdBy: actor?.userId || null,
    });

    this._emit(
      EVENT_TYPES.PARENT_CHILD_LINKED,
      { linkId: link.id, parentUserId: parent.id, childUserId: child.id, relationship: rel },
      { actorId: actor?.userId || null }
    );

    return link;
  }

  async isParentLinkedToChild(parentUserId, childUserId) {
    return this.repo.isParentLinkedToChild(parentUserId, childUserId);
  }

  async getChildrenForParent(parentUserId) {
    const links = await this.repo.findLinksByParent(parentUserId);
    const children = [];
    for (const link of links) {
      const child = await this.repo.findUserById(link.childUserId);
      if (child) {
        children.push({ ...sanitizeUser(child), relationship: link.relationship, isPrimary: link.isPrimary, linkId: link.id });
      }
    }
    return children;
  }

  /**
   * Allow an authenticated PARENT to add an additional child account (creating child login credentials
   * linked to this parent) and return a refreshed parent token containing all linkedLearnerIds.
   */
  async addChildForParent({ parentUserId, child, relationship, documents = [], userAgent = null, ipAddress = null }) {
    const parentUser = await this.repo.findUserById(parentUserId);
    if (!parentUser || parentUser.role !== ROLES.PARENT) {
      throw new ForbiddenError('Only parent accounts can add dependent children', 'FORBIDDEN');
    }
    if (!child || typeof child !== 'object') {
      throw new BadRequestError('Child details are required', 'CHILD_DETAILS_REQUIRED');
    }

    const childEmail = normalizeEmail(child.email);
    const childPhone = normalizePhone(child.phone);
    requireContact(childEmail, childPhone, 'Child account');
    const childName = normalizeFullName(child.fullName, 'Child name');
    const childPassword = validatePasswordStrength(child.password, 'Child password');
    const rel = validateRelationship(relationship || child.relationship || 'PARENT');

    if (parentUser.email && childEmail && parentUser.email === childEmail) {
      throw new BadRequestError('Child must use a different email address than the parent', 'DUPLICATE_PARENT_CHILD_CONTACT');
    }
    if (parentUser.phone && childPhone && parentUser.phone === childPhone) {
      throw new BadRequestError('Child must use a different phone number than the parent', 'DUPLICATE_PARENT_CHILD_CONTACT');
    }

    const rawChildDocs = Array.isArray(child.documents ?? documents) ? (child.documents ?? documents) : [];
    const childDocs = rawChildDocs.length
      ? validateSignupDocuments(rawChildDocs, { requiredTypes: [], label: 'Child document' })
      : [];

    const childHash = await hashPassword(childPassword);

    const created = await this.repo.withTransaction(async (tx) => {
      const childUser = await tx.createUser({
        loginId: generateLoginId('FG-CHD'),
        email: childEmail,
        phone: childPhone,
        fullName: childName,
        passwordHash: childHash,
        role: ROLES.CHILD,
        isActive: true,
        mustChangePassword: false,
        profileComplete: true,
        createdBy: parentUser.id,
      });

      const link = await tx.createParentChildLink({
        parentUserId: parentUser.id,
        childUserId: childUser.id,
        relationship: rel,
        isPrimary: true,
        createdBy: parentUser.id,
      });

      const savedDocs = [];
      for (let i = 0; i < childDocs.length; i += 1) {
        const doc = childDocs[i];
        const storagePath = await resolveDocumentStoragePath({
          rawDoc: rawChildDocs[i] || null,
          validatedDoc: doc,
          userId: childUser.id,
        });
        const stored = await tx.upsertUserDocument({
          userId: childUser.id,
          ...doc,
          storagePath,
          uploadedBy: parentUser.id,
        });
        savedDocs.push(stored);
      }

      return { childUser, link, documents: savedDocs };
    });

    const parentAuth = await this._issueTokenPair(parentUser, { userAgent, ipAddress });

    this._emit(
      EVENT_TYPES.PARENT_CHILD_LINKED,
      { linkId: created.link.id, parentUserId: parentUser.id, childUserId: created.childUser.id, relationship: rel },
      { actorId: parentUser.id, ipAddress }
    );

    return {
      child: sanitizeUser(created.childUser, { linkedParentIds: [parentUser.id] }),
      link: created.link,
      documents: created.documents,
      parentAuth,
    };
  }

  async getParentsForChild(childUserId) {
    const links = await this.repo.findLinksByChild(childUserId);
    const parents = [];
    for (const link of links) {
      const parent = await this.repo.findUserById(link.parentUserId);
      if (parent) {
        parents.push({ ...sanitizeUser(parent), relationship: link.relationship, isPrimary: link.isPrimary, linkId: link.id });
      }
    }
    return parents;
  }

  // --- Flow B: Instructor Credential Creation from INSTRUCTOR_PASSED event ---

  async handleInstructorPassed(event) {
    const eventId = event?.eventId;
    const payload = event?.payload || event?.data || {};

    if (!eventId) {
      throw new BadRequestError('INSTRUCTOR_PASSED event missing eventId', 'INVALID_EVENT');
    }

    if (await this.repo.hasProcessedEvent(eventId)) {
      return { skipped: true, reason: 'ALREADY_PROCESSED' };
    }

    const email = normalizeEmail(payload.email);
    const phone = normalizePhone(payload.phone);
    requireContact(email, phone, 'Instructor candidate');
    const fullName = normalizeFullName(payload.fullName, 'Instructor name');

    const tempPassword = generateTempPassword(14);
    const passwordHash = await hashPassword(tempPassword);
    const loginId = generateLoginId('FG-INS');

    const user = await this.repo.withTransaction(async (tx) => {
      // Check again inside tx for idempotency safety
      if (await tx.hasProcessedEvent(eventId)) {
        return null;
      }
      const created = await tx.createUser({
        loginId,
        email,
        phone,
        fullName,
        passwordHash,
        role: ROLES.INSTRUCTOR,
        isActive: true,
        mustChangePassword: true,
        profileComplete: false,
        createdBy: payload.evaluatedBy || null,
      });
      await tx.markEventProcessed(eventId, EVENT_TYPES.INSTRUCTOR_PASSED);
      return created;
    });

    if (!user) {
      return { skipped: true, reason: 'ALREADY_PROCESSED' };
    }

    this._emit(
      EVENT_TYPES.INSTRUCTOR_CREDENTIALS_CREATED,
      {
        userId: user.id,
        evaluationId: payload.evaluationId || null,
        loginId: user.loginId,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        temporaryPassword: tempPassword,
        mustChangePassword: true,
        profileComplete: false,
      },
      { sourceEventId: eventId }
    );

    return { created: true, user: sanitizeUser(user), temporaryPassword: tempPassword };
  }

  /**
   * Internal service method called by Onboarding Module after Instructor fills profile (Flow B).
   * Never requires Onboarding to write to auth.users directly.
   */
  async markProfileComplete(userId) {
    const user = await this.repo.findUserById(userId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const updated = await this.repo.updateUser(userId, { profileComplete: true });
    this._emit(EVENT_TYPES.INSTRUCTOR_PROFILE_COMPLETED, { userId: updated.id, role: updated.role });
    return sanitizeUser(updated);
  }

  // --- Admin User Management ---

  async listUsers({ role = null, isActive = null, limit = 50, offset = 0 } = {}) {
    if (role && !ALL_ROLES.includes(role)) {
      throw new BadRequestError(`Invalid role filter. Allowed: ${ALL_ROLES.join(', ')}`, 'INVALID_ROLE');
    }
    const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100);
    const safeOffset = Math.max(Number.parseInt(offset, 10) || 0, 0);
    const result = await this.repo.listUsers({ role, isActive, limit: safeLimit, offset: safeOffset });
    return {
      total: result.total,
      limit: safeLimit,
      offset: safeOffset,
      items: result.items.map((u) => sanitizeUser(u)),
    };
  }

  async setUserStatus({ targetUserId, isActive, actor }) {
    const cleanId = validateUuid(targetUserId, 'userId');
    if (typeof isActive !== 'boolean') {
      throw new BadRequestError('isActive must be a boolean', 'INVALID_STATUS');
    }
    if (!isActive && actor?.userId === cleanId) {
      throw new ConflictError('Admin cannot deactivate their own account', 'CANNOT_DEACTIVATE_SELF');
    }

    const user = await this.repo.findUserById(cleanId);
    if (!user) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const updated = await this.repo.withTransaction(async (tx) => {
      const nextPatch = { isActive };
      if (!isActive) {
        nextPatch.tokenVersion = user.tokenVersion + 1;
        await tx.revokeAllUserRefreshTokens(user.id);
      }
      return tx.updateUser(user.id, nextPatch);
    });

    this._emit(
      EVENT_TYPES.USER_STATUS_CHANGED,
      { targetUserId: updated.id, role: updated.role, isActive },
      { actorId: actor?.userId || null }
    );

    return sanitizeUser(updated);
  }

  // --- User & Instructor Document Vault ---

  async uploadUserDocument({ targetUserId, document, actor }) {
    const cleanUserId = validateUuid(targetUserId, 'userId');
    const target = await this.repo.findUserById(cleanUserId);
    if (!target) throw new NotFoundError('User not found', 'USER_NOT_FOUND');

    const isStaff = actor.role === ROLES.ADMIN || actor.role === ROLES.OFFICE_STAFF;
    const isSelf = actor.userId === cleanUserId;
    const isLinkedParent =
      actor.role === ROLES.PARENT && (await this.repo.isParentLinkedToChild(actor.userId, cleanUserId));

    if (!isStaff && !(isSelf && actor.role !== ROLES.CHILD) && !isLinkedParent) {
      throw new ForbiddenError('Not permitted to upload documents for this user', 'FORBIDDEN');
    }

    const validated = validateDocument(document, { label: `${target.role} document` });
    const storagePath = await resolveDocumentStoragePath({
      rawDoc: document,
      validatedDoc: validated,
      userId: cleanUserId,
    });
    const stored = await this.repo.upsertUserDocument({
      userId: cleanUserId,
      ...validated,
      storagePath,
      uploadedBy: actor.userId,
    });
    return stored;
  }

  async listUserDocuments({ targetUserId, actor }) {
    const cleanUserId = validateUuid(targetUserId, 'userId');
    const isStaff = actor.role === ROLES.ADMIN || actor.role === ROLES.OFFICE_STAFF;
    const isSelf = actor.userId === cleanUserId;
    const isLinkedParent =
      actor.role === ROLES.PARENT && (await this.repo.isParentLinkedToChild(actor.userId, cleanUserId));

    if (!isStaff && !isSelf && !isLinkedParent) {
      throw new ForbiddenError('Not permitted to view documents for this user', 'FORBIDDEN');
    }
    return this.repo.findDocumentsByUser(cleanUserId);
  }

  async verifyUserDocument({ documentId, verified, actor }) {
    const cleanDocId = validateUuid(documentId, 'documentId');
    if (typeof verified !== 'boolean') {
      throw new BadRequestError('verified must be a boolean', 'INVALID_STATUS');
    }
    const existing = await this.repo.findDocumentById(cleanDocId);
    if (!existing) throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
    return this.repo.verifyUserDocument(cleanDocId, { verified, verifiedBy: actor.userId });
  }

  // --- Gateway lookup helper (internal service API) ---

  async getAuthStateForToken(userId) {
    const user = await this.repo.findUserById(userId);
    if (!user) return null;
    const linkClaims = await this._getParentLinkClaims(user);
    return {
      id: user.id,
      role: user.role,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      profileComplete: user.profileComplete,
      tokenVersion: user.tokenVersion,
      ...linkClaims,
    };
  }
}

module.exports = { AuthService, sanitizeUser };
