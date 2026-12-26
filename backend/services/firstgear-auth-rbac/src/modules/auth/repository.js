'use strict';

const crypto = require('node:crypto');
const { ConflictError } = require('../../utils/errors');

function clone(value) {
  if (value === null || value === undefined) return value;
  return structuredClone(value);
}

/**
 * Strict in-memory repository implementing the exact constraints and transactional
 * semantics of migrations/001_auth_rbac.sql (schema: auth.*).
 */
class InMemoryAuthRepository {
  constructor() {
    this.users = new Map();
    this.refreshTokens = new Map();
    this.parentChildLinks = new Map();
    this.passwordResetTokens = new Map();
    this.processedEvents = new Map();
    this.userDocuments = new Map();
    this._txDepth = 0;
  }

  _snapshot() {
    return {
      users: clone(this.users),
      refreshTokens: clone(this.refreshTokens),
      parentChildLinks: clone(this.parentChildLinks),
      passwordResetTokens: clone(this.passwordResetTokens),
      processedEvents: clone(this.processedEvents),
      userDocuments: clone(this.userDocuments),
    };
  }

  _restore(snap) {
    this.users = snap.users;
    this.refreshTokens = snap.refreshTokens;
    this.parentChildLinks = snap.parentChildLinks;
    this.passwordResetTokens = snap.passwordResetTokens;
    this.processedEvents = snap.processedEvents;
    this.userDocuments = snap.userDocuments;
  }

  async withTransaction(fn) {
    const snap = this._txDepth === 0 ? this._snapshot() : null;
    this._txDepth += 1;
    try {
      const result = await fn(this);
      this._txDepth -= 1;
      return result;
    } catch (err) {
      this._txDepth -= 1;
      if (snap) {
        this._restore(snap);
      }
      throw err;
    }
  }

  // --- users ---

  async createUser(data) {
    const now = new Date().toISOString();
    const id = data.id || crypto.randomUUID();
    const loginId = data.loginId;
    const email = data.email ? data.email.toLowerCase() : null;
    const phone = data.phone || null;

    if (!email && !phone) {
      throw new ConflictError('User requires either email or phone', 'CONSTRAINT_VIOLATION');
    }

    for (const existing of this.users.values()) {
      if (existing.loginId === loginId) {
        throw new ConflictError(`login_id '${loginId}' is already in use`, 'LOGIN_ID_EXISTS');
      }
      if (email && existing.email === email) {
        throw new ConflictError(`Email '${email}' is already registered`, 'EMAIL_EXISTS');
      }
      if (phone && existing.phone === phone) {
        throw new ConflictError(`Phone '${phone}' is already registered`, 'PHONE_EXISTS');
      }
    }

    const user = {
      id,
      loginId,
      email,
      phone,
      fullName: data.fullName,
      passwordHash: data.passwordHash,
      role: data.role,
      isActive: data.isActive ?? true,
      mustChangePassword: data.mustChangePassword ?? false,
      profileComplete: data.profileComplete ?? true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      tokenVersion: 0,
      createdBy: data.createdBy || null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(id, user);
    return clone(user);
  }

  async findUserById(id) {
    const user = this.users.get(id);
    return user ? clone(user) : null;
  }

  async findUserByIdentifier(identifier) {
    if (!identifier) return null;
    const raw = String(identifier).trim();
    const lower = raw.toLowerCase();
    for (const user of this.users.values()) {
      if (
        (user.email && user.email === lower) ||
        (user.phone && user.phone === raw) ||
        user.loginId.toLowerCase() === lower
      ) {
        return clone(user);
      }
    }
    return null;
  }

  async updateUser(id, patch) {
    const user = this.users.get(id);
    if (!user) return null;

    if (patch.email !== undefined && patch.email !== user.email) {
      const normalized = patch.email ? patch.email.toLowerCase() : null;
      for (const existing of this.users.values()) {
        if (existing.id !== id && normalized && existing.email === normalized) {
          throw new ConflictError(`Email '${normalized}' is already registered`, 'EMAIL_EXISTS');
        }
      }
      user.email = normalized;
    }

    if (patch.phone !== undefined && patch.phone !== user.phone) {
      for (const existing of this.users.values()) {
        if (existing.id !== id && patch.phone && existing.phone === patch.phone) {
          throw new ConflictError(`Phone '${patch.phone}' is already registered`, 'PHONE_EXISTS');
        }
      }
      user.phone = patch.phone;
    }

    const allowedFields = [
      'fullName',
      'passwordHash',
      'isActive',
      'mustChangePassword',
      'profileComplete',
      'failedLoginAttempts',
      'lockedUntil',
      'tokenVersion',
      'lastLoginAt',
    ];
    for (const field of allowedFields) {
      if (patch[field] !== undefined) {
        user[field] = patch[field];
      }
    }
    user.updatedAt = new Date().toISOString();
    return clone(user);
  }

  async listUsers({ role = null, isActive = null, limit = 50, offset = 0 } = {}) {
    let items = [...this.users.values()];
    if (role) {
      items = items.filter((u) => u.role === role);
    }
    if (typeof isActive === 'boolean') {
      items = items.filter((u) => u.isActive === isActive);
    }
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      total: items.length,
      items: items.slice(offset, offset + limit).map(clone),
    };
  }

  // --- refresh_tokens ---

  async createRefreshToken(data) {
    for (const existing of this.refreshTokens.values()) {
      if (existing.tokenHash === data.tokenHash) {
        throw new ConflictError('Duplicate refresh token hash', 'TOKEN_HASH_EXISTS');
      }
    }
    const token = {
      id: data.id || crypto.randomUUID(),
      userId: data.userId,
      tokenHash: data.tokenHash,
      familyId: data.familyId || crypto.randomUUID(),
      expiresAt: data.expiresAt,
      revokedAt: null,
      replacedByTokenId: null,
      userAgent: data.userAgent || null,
      ipAddress: data.ipAddress || null,
      createdAt: new Date().toISOString(),
    };
    this.refreshTokens.set(token.id, token);
    return clone(token);
  }

  async findRefreshTokenByHash(tokenHash) {
    for (const token of this.refreshTokens.values()) {
      if (token.tokenHash === tokenHash) {
        return clone(token);
      }
    }
    return null;
  }

  async revokeRefreshToken(id, replacedByTokenId = null) {
    const token = this.refreshTokens.get(id);
    if (!token) return null;
    token.revokedAt = token.revokedAt || new Date().toISOString();
    if (replacedByTokenId) {
      token.replacedByTokenId = replacedByTokenId;
    }
    return clone(token);
  }

  async revokeTokenFamily(familyId) {
    let count = 0;
    const now = new Date().toISOString();
    for (const token of this.refreshTokens.values()) {
      if (token.familyId === familyId && !token.revokedAt) {
        token.revokedAt = now;
        count += 1;
      }
    }
    return count;
  }

  async revokeAllUserRefreshTokens(userId) {
    let count = 0;
    const now = new Date().toISOString();
    for (const token of this.refreshTokens.values()) {
      if (token.userId === userId && !token.revokedAt) {
        token.revokedAt = now;
        count += 1;
      }
    }
    return count;
  }

  // --- parent_child_links ---

  async createParentChildLink(data) {
    if (data.parentUserId === data.childUserId) {
      throw new ConflictError('Parent and child accounts must be distinct', 'SELF_LINK_NOT_ALLOWED');
    }

    const isPrimary = data.isPrimary ?? true;
    for (const existing of this.parentChildLinks.values()) {
      if (existing.parentUserId === data.parentUserId && existing.childUserId === data.childUserId) {
        throw new ConflictError('Parent and child accounts are already linked', 'LINK_EXISTS');
      }
      if (isPrimary && existing.childUserId === data.childUserId && existing.isPrimary) {
        throw new ConflictError('Child already has a primary parent linked', 'PRIMARY_PARENT_EXISTS');
      }
    }

    const link = {
      id: data.id || crypto.randomUUID(),
      parentUserId: data.parentUserId,
      childUserId: data.childUserId,
      relationship: data.relationship || 'PARENT',
      isPrimary,
      createdBy: data.createdBy || null,
      createdAt: new Date().toISOString(),
    };
    this.parentChildLinks.set(link.id, link);
    return clone(link);
  }

  async findLinksByParent(parentUserId) {
    return [...this.parentChildLinks.values()]
      .filter((l) => l.parentUserId === parentUserId)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  async findLinksByChild(childUserId) {
    return [...this.parentChildLinks.values()]
      .filter((l) => l.childUserId === childUserId)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.createdAt.localeCompare(b.createdAt))
      .map(clone);
  }

  async isParentLinkedToChild(parentUserId, childUserId) {
    for (const link of this.parentChildLinks.values()) {
      if (link.parentUserId === parentUserId && link.childUserId === childUserId) {
        return true;
      }
    }
    return false;
  }

  // --- password_reset_tokens ---

  async createPasswordResetToken(data) {
    const token = {
      id: data.id || crypto.randomUUID(),
      userId: data.userId,
      tokenHash: data.tokenHash,
      expiresAt: data.expiresAt,
      usedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.passwordResetTokens.set(token.id, token);
    return clone(token);
  }

  async findPasswordResetTokenByHash(tokenHash) {
    for (const token of this.passwordResetTokens.values()) {
      if (token.tokenHash === tokenHash) {
        return clone(token);
      }
    }
    return null;
  }

  async markPasswordResetTokenUsed(id) {
    const token = this.passwordResetTokens.get(id);
    if (!token) return null;
    token.usedAt = new Date().toISOString();
    return clone(token);
  }

  async invalidateUserResetTokens(userId) {
    const now = new Date().toISOString();
    for (const token of this.passwordResetTokens.values()) {
      if (token.userId === userId && !token.usedAt) {
        token.usedAt = now;
      }
    }
  }

  // --- processed_events (idempotency) ---

  async hasProcessedEvent(eventId) {
    return this.processedEvents.has(eventId);
  }

  async markEventProcessed(eventId, eventType) {
    this.processedEvents.set(eventId, {
      eventId,
      eventType,
      processedAt: new Date().toISOString(),
    });
  }

  // --- user_documents (ID_PROOF, ADDRESS_PROOF, PHOTO, DRIVING_LICENCE, LEARNERS_LICENCE) ---

  async upsertUserDocument(data) {
    const now = new Date().toISOString();
    for (const existing of this.userDocuments.values()) {
      if (existing.userId === data.userId && existing.docType === data.docType) {
        existing.docNumber = data.docNumber ?? null;
        existing.expiryDate = data.expiryDate ?? null;
        existing.fileName = data.fileName;
        existing.mimeType = data.mimeType;
        existing.fileSizeBytes = data.fileSizeBytes;
        existing.storagePath = data.storagePath;
        existing.checksumSha256 = data.checksumSha256;
        existing.verified = false;
        existing.verifiedBy = null;
        existing.verifiedAt = null;
        existing.uploadedBy = data.uploadedBy || null;
        existing.updatedAt = now;
        return clone(existing);
      }
    }

    const doc = {
      id: data.id || crypto.randomUUID(),
      userId: data.userId,
      docType: data.docType,
      docNumber: data.docNumber ?? null,
      expiryDate: data.expiryDate ?? null,
      fileName: data.fileName,
      mimeType: data.mimeType,
      fileSizeBytes: data.fileSizeBytes,
      storagePath: data.storagePath,
      checksumSha256: data.checksumSha256,
      verified: false,
      verifiedBy: null,
      verifiedAt: null,
      uploadedBy: data.uploadedBy || null,
      createdAt: now,
      updatedAt: now,
    };
    this.userDocuments.set(doc.id, doc);
    return clone(doc);
  }

  async findDocumentsByUser(userId) {
    return [...this.userDocuments.values()]
      .filter((d) => d.userId === userId)
      .sort((a, b) => a.docType.localeCompare(b.docType))
      .map(clone);
  }

  async findDocumentById(id) {
    const doc = this.userDocuments.get(id);
    return doc ? clone(doc) : null;
  }

  async verifyUserDocument(id, { verified, verifiedBy }) {
    const doc = this.userDocuments.get(id);
    if (!doc) return null;
    doc.verified = Boolean(verified);
    doc.verifiedBy = verified ? verifiedBy || null : null;
    doc.verifiedAt = verified ? new Date().toISOString() : null;
    doc.updatedAt = new Date().toISOString();
    return clone(doc);
  }
}

/**
 * PostgreSQL repository adapter matching the exact schema in migrations/001_auth_rbac.sql.
 * Accepts a `pg.Pool` instance (or compatible `{ connect, query }` object).
 */
class PgAuthRepository {
  constructor(pool, client = null) {
    this.pool = pool;
    this.client = client || pool;
  }

  static _mapUser(row) {
    if (!row) return null;
    return {
      id: row.id,
      loginId: row.login_id,
      email: row.email,
      phone: row.phone,
      fullName: row.full_name,
      passwordHash: row.password_hash,
      role: row.role,
      isActive: row.is_active,
      mustChangePassword: row.must_change_password,
      profileComplete: row.profile_complete,
      failedLoginAttempts: row.failed_login_attempts,
      lockedUntil: row.locked_until ? new Date(row.locked_until).toISOString() : null,
      tokenVersion: row.token_version,
      createdBy: row.created_by,
      lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async withTransaction(fn) {
    if (this.client !== this.pool) {
      return fn(this);
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const txRepo = new PgAuthRepository(this.pool, client);
      const result = await fn(txRepo);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async createUser(data) {
    try {
      const { rows } = await this.client.query(
        `INSERT INTO auth.users
          (login_id, email, phone, full_name, password_hash, role, is_active, must_change_password, profile_complete, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          data.loginId,
          data.email ? data.email.toLowerCase() : null,
          data.phone || null,
          data.fullName,
          data.passwordHash,
          data.role,
          data.isActive ?? true,
          data.mustChangePassword ?? false,
          data.profileComplete ?? true,
          data.createdBy || null,
        ]
      );
      return PgAuthRepository._mapUser(rows[0]);
    } catch (err) {
      if (err && err.code === '23505') {
        throw new ConflictError('Account with that email, phone, or login ID already exists', 'DUPLICATE_USER');
      }
      throw err;
    }
  }

  async findUserById(id) {
    const { rows } = await this.client.query('SELECT * FROM auth.users WHERE id = $1', [id]);
    return PgAuthRepository._mapUser(rows[0]);
  }

  async findUserByIdentifier(identifier) {
    const raw = String(identifier).trim();
    const { rows } = await this.client.query(
      `SELECT * FROM auth.users
       WHERE LOWER(email) = LOWER($1) OR phone = $1 OR LOWER(login_id) = LOWER($1)
       LIMIT 1`,
      [raw]
    );
    return PgAuthRepository._mapUser(rows[0]);
  }

  async updateUser(id, patch) {
    const columnMap = {
      email: 'email',
      phone: 'phone',
      fullName: 'full_name',
      passwordHash: 'password_hash',
      isActive: 'is_active',
      mustChangePassword: 'must_change_password',
      profileComplete: 'profile_complete',
      failedLoginAttempts: 'failed_login_attempts',
      lockedUntil: 'locked_until',
      tokenVersion: 'token_version',
      lastLoginAt: 'last_login_at',
    };
    const sets = [];
    const values = [];
    let idx = 1;
    for (const [key, col] of Object.entries(columnMap)) {
      if (patch[key] !== undefined) {
        sets.push(`${col} = $${idx}`);
        values.push(patch[key]);
        idx += 1;
      }
    }
    if (sets.length === 0) return this.findUserById(id);
    values.push(id);
    const { rows } = await this.client.query(
      `UPDATE auth.users SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    return PgAuthRepository._mapUser(rows[0]);
  }

  async listUsers({ role = null, isActive = null, limit = 50, offset = 0 } = {}) {
    const where = [];
    const values = [];
    let idx = 1;
    if (role) {
      where.push(`role = $${idx}`);
      values.push(role);
      idx += 1;
    }
    if (typeof isActive === 'boolean') {
      where.push(`is_active = $${idx}`);
      values.push(isActive);
      idx += 1;
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRes = await this.client.query(`SELECT COUNT(*)::int AS total FROM auth.users ${whereSql}`, values);
    const { rows } = await this.client.query(
      `SELECT * FROM auth.users ${whereSql} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...values, limit, offset]
    );
    return {
      total: countRes.rows[0].total,
      items: rows.map(PgAuthRepository._mapUser),
    };
  }

  async createRefreshToken(data) {
    const { rows } = await this.client.query(
      `INSERT INTO auth.refresh_tokens (user_id, token_hash, family_id, expires_at, user_agent, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [data.userId, data.tokenHash, data.familyId || crypto.randomUUID(), data.expiresAt, data.userAgent || null, data.ipAddress || null]
    );
    const r = rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      familyId: r.family_id,
      expiresAt: new Date(r.expires_at).toISOString(),
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
      replacedByTokenId: r.replaced_by_token_id,
      userAgent: r.user_agent,
      ipAddress: r.ip_address,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async findRefreshTokenByHash(tokenHash) {
    const { rows } = await this.client.query(
      'SELECT * FROM auth.refresh_tokens WHERE token_hash = $1',
      [tokenHash]
    );
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      familyId: r.family_id,
      expiresAt: new Date(r.expires_at).toISOString(),
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
      replacedByTokenId: r.replaced_by_token_id,
      userAgent: r.user_agent,
      ipAddress: r.ip_address,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async revokeRefreshToken(id, replacedByTokenId = null) {
    await this.client.query(
      `UPDATE auth.refresh_tokens
       SET revoked_at = COALESCE(revoked_at, NOW()), replaced_by_token_id = COALESCE($2, replaced_by_token_id)
       WHERE id = $1`,
      [id, replacedByTokenId]
    );
  }

  async revokeTokenFamily(familyId) {
    const res = await this.client.query(
      'UPDATE auth.refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL',
      [familyId]
    );
    return res.rowCount;
  }

  async revokeAllUserRefreshTokens(userId) {
    const res = await this.client.query(
      'UPDATE auth.refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId]
    );
    return res.rowCount;
  }

  async createParentChildLink(data) {
    try {
      const { rows } = await this.client.query(
        `INSERT INTO auth.parent_child_links (parent_user_id, child_user_id, relationship, is_primary, created_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [data.parentUserId, data.childUserId, data.relationship || 'PARENT', data.isPrimary ?? true, data.createdBy || null]
      );
      const r = rows[0];
      return {
        id: r.id,
        parentUserId: r.parent_user_id,
        childUserId: r.child_user_id,
        relationship: r.relationship,
        isPrimary: r.is_primary,
        createdBy: r.created_by,
        createdAt: new Date(r.created_at).toISOString(),
      };
    } catch (err) {
      if (err && err.code === '23505') {
        throw new ConflictError('Parent-child link violates uniqueness constraint', 'LINK_EXISTS');
      }
      throw err;
    }
  }

  async findLinksByParent(parentUserId) {
    const { rows } = await this.client.query(
      'SELECT * FROM auth.parent_child_links WHERE parent_user_id = $1 ORDER BY is_primary DESC, created_at ASC',
      [parentUserId]
    );
    return rows.map((r) => ({
      id: r.id,
      parentUserId: r.parent_user_id,
      childUserId: r.child_user_id,
      relationship: r.relationship,
      isPrimary: r.is_primary,
      createdBy: r.created_by,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async findLinksByChild(childUserId) {
    const { rows } = await this.client.query(
      'SELECT * FROM auth.parent_child_links WHERE child_user_id = $1 ORDER BY is_primary DESC, created_at ASC',
      [childUserId]
    );
    return rows.map((r) => ({
      id: r.id,
      parentUserId: r.parent_user_id,
      childUserId: r.child_user_id,
      relationship: r.relationship,
      isPrimary: r.is_primary,
      createdBy: r.created_by,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async isParentLinkedToChild(parentUserId, childUserId) {
    const { rowCount } = await this.client.query(
      'SELECT 1 FROM auth.parent_child_links WHERE parent_user_id = $1 AND child_user_id = $2 LIMIT 1',
      [parentUserId, childUserId]
    );
    return rowCount > 0;
  }

  async createPasswordResetToken(data) {
    const { rows } = await this.client.query(
      `INSERT INTO auth.password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3) RETURNING *`,
      [data.userId, data.tokenHash, data.expiresAt]
    );
    const r = rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      expiresAt: new Date(r.expires_at).toISOString(),
      usedAt: r.used_at ? new Date(r.used_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async findPasswordResetTokenByHash(tokenHash) {
    const { rows } = await this.client.query(
      'SELECT * FROM auth.password_reset_tokens WHERE token_hash = $1',
      [tokenHash]
    );
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      expiresAt: new Date(r.expires_at).toISOString(),
      usedAt: r.used_at ? new Date(r.used_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async markPasswordResetTokenUsed(id) {
    await this.client.query(
      'UPDATE auth.password_reset_tokens SET used_at = NOW() WHERE id = $1',
      [id]
    );
  }

  async invalidateUserResetTokens(userId) {
    await this.client.query(
      'UPDATE auth.password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [userId]
    );
  }

  async hasProcessedEvent(eventId) {
    const { rowCount } = await this.client.query(
      'SELECT 1 FROM auth.processed_events WHERE event_id = $1',
      [eventId]
    );
    return rowCount > 0;
  }

  async markEventProcessed(eventId, eventType) {
    await this.client.query(
      `INSERT INTO auth.processed_events (event_id, event_type)
       VALUES ($1, $2) ON CONFLICT (event_id) DO NOTHING`,
      [eventId, eventType]
    );
  }

  static _mapDocument(r) {
    if (!r) return null;
    return {
      id: r.id,
      userId: r.user_id,
      docType: r.doc_type,
      docNumber: r.doc_number,
      expiryDate: r.expiry_date ? String(r.expiry_date).slice(0, 10) : null,
      fileName: r.file_name,
      mimeType: r.mime_type,
      fileSizeBytes: r.file_size_bytes,
      storagePath: r.storage_path,
      checksumSha256: r.checksum_sha256,
      verified: r.verified,
      verifiedBy: r.verified_by,
      verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : null,
      uploadedBy: r.uploaded_by,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async upsertUserDocument(data) {
    const { rows } = await this.client.query(
      `INSERT INTO auth.user_documents
        (user_id, doc_type, doc_number, expiry_date, file_name, mime_type, file_size_bytes, storage_path, checksum_sha256, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (user_id, doc_type) DO UPDATE SET
         doc_number = EXCLUDED.doc_number,
         expiry_date = EXCLUDED.expiry_date,
         file_name = EXCLUDED.file_name,
         mime_type = EXCLUDED.mime_type,
         file_size_bytes = EXCLUDED.file_size_bytes,
         storage_path = EXCLUDED.storage_path,
         checksum_sha256 = EXCLUDED.checksum_sha256,
         verified = FALSE,
         verified_by = NULL,
         verified_at = NULL,
         uploaded_by = EXCLUDED.uploaded_by
       RETURNING *`,
      [
        data.userId,
        data.docType,
        data.docNumber ?? null,
        data.expiryDate ?? null,
        data.fileName,
        data.mimeType,
        data.fileSizeBytes,
        data.storagePath,
        data.checksumSha256,
        data.uploadedBy || null,
      ]
    );
    return PgAuthRepository._mapDocument(rows[0]);
  }

  async findDocumentsByUser(userId) {
    const { rows } = await this.client.query(
      'SELECT * FROM auth.user_documents WHERE user_id = $1 ORDER BY doc_type ASC',
      [userId]
    );
    return rows.map(PgAuthRepository._mapDocument);
  }

  async findDocumentById(id) {
    const { rows } = await this.client.query('SELECT * FROM auth.user_documents WHERE id = $1', [id]);
    return PgAuthRepository._mapDocument(rows[0]);
  }

  async verifyUserDocument(id, { verified, verifiedBy }) {
    const { rows } = await this.client.query(
      `UPDATE auth.user_documents
       SET verified = $2::boolean,
           verified_by = CASE WHEN $2::boolean THEN $3::uuid ELSE NULL END,
           verified_at = CASE WHEN $2::boolean THEN NOW() ELSE NULL END
       WHERE id = $1::uuid
       RETURNING *`,
      [id, Boolean(verified), verifiedBy || null]
    );
    return PgAuthRepository._mapDocument(rows[0]);
  }
}

module.exports = { InMemoryAuthRepository, PgAuthRepository };
