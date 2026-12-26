'use strict';

const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  FIELD_STAFF: 'FIELD_STAFF',
  OFFICE_STAFF: 'OFFICE_STAFF',
  INSTRUCTOR: 'INSTRUCTOR',
  PARENT: 'PARENT',
  CHILD: 'CHILD',
  SELF: 'SELF',
});

const INVOICE_TYPES = Object.freeze({
  COURSE: 'COURSE',
  EXTRA_LESSON: 'EXTRA_LESSON',
  REFRESHER: 'REFRESHER',
  RTO_SERVICE: 'RTO_SERVICE',
});

const INVOICE_STATUSES = Object.freeze({
  ISSUED: 'ISSUED',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  PAID: 'PAID',
  VOID: 'VOID',
});

const PAYMENT_METHODS = Object.freeze({
  CASH: 'CASH',
  UPI: 'UPI',
  CARD: 'CARD',
});

const PAYMENT_STATUSES = Object.freeze({
  COMPLETED: 'COMPLETED',
  REFUNDED: 'REFUNDED',
});

const PAYOUT_STATUSES = Object.freeze({
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  PAID: 'PAID',
});

const VEHICLE_TYPES = Object.freeze(['SCOOTER', 'CAR']);

const DEFAULT_PACKAGES = Object.freeze([
  {
    code: 'TWO_WHEELER',
    name: 'Two-Wheeler',
    description: '10 riding lessons of 30 minutes on a scooter and a road signs class',
    vehicleType: 'SCOOTER',
    lessonCount: 10,
    lessonDurationMin: 30,
    isPerLesson: false,
    schoolFeePaise: 350000, // ₹3,500
    rtoFeePaise: 0,
    extraLessonFeePaise: 45000, // ₹450
    gstRateBps: 1800, // 18%
    gstMode: 'EXCLUSIVE',
    isActive: true,
  },
  {
    code: 'CAR_LEARNER',
    name: 'Car Learner',
    description: '20 driving lessons of 45 minutes in a dual-control car, pick-up from home, theory classes and 4 simulator sessions',
    vehicleType: 'CAR',
    lessonCount: 20,
    lessonDurationMin: 45,
    isPerLesson: false,
    schoolFeePaise: 750000, // ₹7,500
    rtoFeePaise: 0,
    extraLessonFeePaise: 45000, // ₹450
    gstRateBps: 1800,
    gstMode: 'EXCLUSIVE',
    isActive: true,
  },
  {
    code: 'CAR_LICENCE',
    name: 'Car + Licence',
    description: 'Everything in Car Learner plus licence forms, RTO test booking and school car on test day (govt RTO fee separated)',
    vehicleType: 'CAR',
    lessonCount: 20,
    lessonDurationMin: 45,
    isPerLesson: false,
    schoolFeePaise: 900000, // ₹9,000 taxable school fee
    rtoFeePaise: 150000, // ₹1,500 pass-through govt RTO fee (0% GST)
    extraLessonFeePaise: 45000, // ₹450
    gstRateBps: 1800,
    gstMode: 'EXCLUSIVE',
    isActive: true,
  },
  {
    code: 'REFRESHER',
    name: 'Refresher',
    description: 'One-hour lesson for licence holders who want their confidence back',
    vehicleType: 'CAR',
    lessonCount: 1,
    lessonDurationMin: 60,
    isPerLesson: true,
    schoolFeePaise: 70000, // ₹700 / lesson
    rtoFeePaise: 0,
    extraLessonFeePaise: 70000,
    gstRateBps: 1800,
    gstMode: 'EXCLUSIVE',
    isActive: true,
  },
]);

module.exports = {
  ROLES,
  INVOICE_TYPES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYOUT_STATUSES,
  VEHICLE_TYPES,
  DEFAULT_PACKAGES,
};
