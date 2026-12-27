import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Lock, Unlock } from 'lucide-react';
import {
  createLearnerCheckout,
  enrollInCoursePlan,
  getMyCourseEnrollments,
  listCoursePlans,
} from '../lib/api.js';
import CourseCheckoutModal from './CourseCheckoutModal.jsx';

export default function CoursePlanView({
  learnerId,
  learnerName,
  isChild,
  isParent,
  onBanner,
  onNotify,
}) {
  const [published, setPublished] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [activeEnrollmentId, setActiveEnrollmentId] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkout, setCheckout] = useState(null);
  const [initiatingId, setInitiatingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pubRes, enrRes] = await Promise.all([
        listCoursePlans({ status: 'PUBLISHED' }),
        learnerId ? getMyCourseEnrollments(learnerId) : Promise.resolve({ data: [] }),
      ]);
      setPublished(pubRes?.data || []);
      const enrs = enrRes?.data || [];
      setEnrollments(enrs);
      setActiveEnrollmentId((prev) => (enrs.some((e) => e.id === prev) ? prev : enrs[0]?.id || ''));
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [learnerId, onBanner]);

  useEffect(() => {
    load();
  }, [load]);

  const handleJoin = async (plan) => {
    if (!learnerId || !learnerName || isChild) return;
    setInitiatingId(plan.id);
    try {
      const res = await createLearnerCheckout(learnerId, {
        courseType: plan.course_type,
      });
      if (!res?.invoice) {
        throw new Error('Could not initialize payment invoice.');
      }
      setCheckout({ plan, invoice: res.invoice });
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    } finally {
      setInitiatingId('');
    }
  };

  const handleCheckoutPaid = async (paidInvoice) => {
    if (!checkout?.plan) return;
    const { plan } = checkout;
    await enrollInCoursePlan(plan.id, {
      learnerId,
      learnerName,
      paymentInvoiceId: paidInvoice.id,
    });
    setCheckout(null);
    onNotify?.(`Payment complete! "${plan.title}" unlocked — Day 1 is now open.`, 'success');
    await load();
  };

  const activeEnr = enrollments.find((e) => e.id === activeEnrollmentId) || enrollments[0] || null;
  const joinedPlanIds = new Set(enrollments.map((e) => e.course_plan_id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Active Day-by-Day Roadmap */}
      <div className="fg-ops-panel">
        <div className="fg-ops-panel-head">
          <div>
            <h2 className="fg-ops-panel-title">{isParent ? `${learnerName}'s Course Roadmap` : 'My Day-by-Day Course Roadmap'}</h2>
            <span className="fg-ops-panel-meta">
              Day 1 opens immediately on enrollment. Future days unlock automatically as your instructor marks each day complete.
            </span>
          </div>
          {enrollments.length > 1 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {enrollments.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className={`fg-ops-btn is-sm ${activeEnr?.id === e.id ? 'is-primary' : ''}`}
                  onClick={() => setActiveEnrollmentId(e.id)}
                >
                  {e.course_title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="fg-ops-panel-body">
          {loading ? (
            <div className="fg-ops-empty-row" style={{ padding: 24, textAlign: 'center' }}>Loading course plan…</div>
          ) : !activeEnr ? (
            <div className="fg-ops-empty-row" style={{ padding: 28, textAlign: 'center' }}>
              <BookOpen size={20} style={{ marginBottom: 6, opacity: 0.6 }} />
              <div>
                {isChild
                  ? 'No active course roadmap yet. Ask your parent or instructor to enroll you in a published course.'
                  : 'No active course roadmap yet. Choose a published instructor course below to start Day 1.'}
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 16 }}>{activeEnr.course_title}</strong>
                  <div style={{ fontSize: 12, color: '#6b7280' }}>
                    Designed by {activeEnr.creator_name || 'Instructor'} · {activeEnr.vehicle_type} · {activeEnr.totalDays} days
                  </div>
                </div>
                <span className={activeEnr.status === 'COMPLETED' ? 'fg-ops-tag is-ok' : 'fg-ops-tag is-warn'}>
                  {activeEnr.completedCount} / {activeEnr.totalDays} Completed ({activeEnr.progressPct}%)
                </span>
              </div>

              <div style={{ height: 8, background: '#e5e7eb', borderRadius: 99, overflow: 'hidden', marginBottom: 18 }}>
                <div
                  style={{
                    width: `${activeEnr.progressPct}%`,
                    height: '100%',
                    background: '#EA580C',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(250px, 100%), 1fr))', gap: 12 }}>
                {activeEnr.days.map((d) => {
                  const locked = d.status === 'LOCKED';
                  const completed = d.status === 'COMPLETED';
                  const unlocked = d.status === 'UNLOCKED';
                  return (
                    <div
                      key={d.day_number}
                      style={{
                        border: unlocked
                          ? '1.5px solid #EA580C'
                          : completed
                            ? '1px solid #86efac'
                            : '1px solid #e5e7eb',
                        borderRadius: 6,
                        padding: 13,
                        background: locked ? '#f9fafb' : completed ? '#f0fdf4' : '#fff7ed',
                        opacity: locked ? 0.72 : 1,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="fg-ops-mono" style={{ fontSize: 12, fontWeight: 700, color: unlocked ? '#C2410C' : '#374151' }}>
                          DAY {d.day_number}
                        </span>
                        <span
                          className={
                            completed ? 'fg-ops-tag is-ok' : unlocked ? 'fg-ops-tag is-warn' : 'fg-ops-tag'
                          }
                        >
                          {completed && <CheckCircle2 size={11} />}
                          {unlocked && <Unlock size={11} />}
                          {locked && <Lock size={11} />}
                          {completed ? 'Completed' : unlocked ? 'Open' : 'Locked'}
                        </span>
                      </div>

                      <div style={{ fontWeight: 600, fontSize: 14, color: '#111827' }}>{d.title}</div>
                      <div style={{ fontSize: 11, color: '#4b5563' }}>
                        {d.session_type.replace('_', ' ')} · {d.duration_minutes} min
                      </div>

                      {d.focus_skills && (
                        <div style={{ fontSize: 12, color: '#374151' }}>
                          <strong>Focus:</strong> {d.focus_skills}
                        </div>
                      )}
                      {!locked && d.description && (
                        <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.4 }}>{d.description}</div>
                      )}
                      {d.instructor_notes && (
                        <div style={{ fontSize: 12, color: '#111827', borderTop: '1px solid rgba(0,0,0,0.08)', paddingTop: 6, marginTop: 2 }}>
                          <strong>Instructor note:</strong> {d.instructor_notes}
                        </div>
                      )}
                      {locked && (
                        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>
                          Complete Day {d.day_number - 1} to unlock
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Published Instructor-Designed Courses Catalog */}
      <div className="fg-ops-panel">
        <div className="fg-ops-panel-head">
          <div>
            <h2 className="fg-ops-panel-title">Available Instructor Courses</h2>
            <span className="fg-ops-panel-meta">
              {isParent
                ? `Enrolling for: ${learnerName || 'selected child'}`
                : isChild
                  ? 'Read-only preview — ask your parent to enroll you.'
                  : 'Pick a structured 10–30 day plan designed by FirstGear instructors.'}
            </span>
          </div>
        </div>
        <div className="fg-ops-panel-body">
          {published.length === 0 ? (
            <div className="fg-ops-empty-row" style={{ padding: 24, textAlign: 'center' }}>
              No instructor courses have been published yet. Check back once your instructor publishes a course.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))', gap: 12 }}>
              {published.map((p) => {
                const alreadyJoined = joinedPlanIds.has(p.id);
                return (
                  <div
                    key={p.id}
                    style={{
                      border: '1px solid #e5e7eb',
                      borderRadius: 6,
                      padding: 14,
                      background: '#fff',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 15 }}>{p.title}</strong>
                    <div style={{ fontSize: 12, color: '#4b5563' }}>
                      By {p.instructor_name || 'Instructor'} · {p.vehicle_type} · <strong>{p.day_count || p.total_days} days</strong>
                    </div>
                    {p.description && (
                      <p style={{ fontSize: 12, color: '#6b7280', margin: 0 }}>{p.description}</p>
                    )}
                    <div style={{ marginTop: 'auto', paddingTop: 6 }}>
                      {alreadyJoined ? (
                        <span className="fg-ops-tag is-ok">Enrolled</span>
                      ) : isChild ? (
                        <span className="fg-ops-tag">Parent enrollment required</span>
                      ) : (
                        <button
                          type="button"
                          className="fg-ops-btn is-primary is-sm"
                          onClick={() => handleJoin(p)}
                          disabled={initiatingId === p.id}
                        >
                          {initiatingId === p.id ? 'Preparing Checkout…' : 'Pay & Unlock Day 1'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {!isChild && checkout && (
        <CourseCheckoutModal
          open={Boolean(checkout)}
          learnerId={learnerId}
          learnerName={learnerName}
          courseTitle={checkout.plan?.title}
          invoice={checkout.invoice}
          onClose={() => setCheckout(null)}
          onPaid={handleCheckoutPaid}
        />
      )}
    </div>
  );
}
