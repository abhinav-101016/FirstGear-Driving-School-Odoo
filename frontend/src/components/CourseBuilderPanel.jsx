import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  createCoursePlan,
  deleteCoursePlan,
  enrollInCoursePlan,
  getCourseLearners,
  getCoursePlan,
  getCourseTemplate,
  listCoursePlans,
  updateCoursePlan,
  updateLearnerDayStatus,
} from '../lib/api.js';

const SESSION_TYPES = ['PRACTICAL', 'SIMULATOR', 'THEORY', 'MOCK_TEST', 'RTO_PREP'];

function blankDay(dayNumber, vehicleType) {
  return {
    dayNumber,
    title: `Day ${dayNumber} Lesson`,
    focusSkills: '',
    description: '',
    sessionType: 'PRACTICAL',
    durationMinutes: vehicleType === 'SCOOTER' ? 30 : 45,
  };
}

function statusTagClass(status) {
  if (status === 'PUBLISHED' || status === 'COMPLETED') return 'fg-ops-tag is-ok';
  if (status === 'UNLOCKED') return 'fg-ops-tag is-warn';
  if (status === 'ARCHIVED') return 'fg-ops-tag is-bad';
  return 'fg-ops-tag';
}

export default function CourseBuilderPanel({ onBanner, onNotify }) {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);

  // Mode: 'list' | 'edit' | 'learners'
  const [mode, setMode] = useState('list');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    courseType: 'CAR_LEARNER',
    vehicleType: 'CAR',
    totalDays: 20,
    status: 'DRAFT',
    days: [],
  });

  // Learner Progression state
  const [activePlan, setActivePlan] = useState(null);
  const [learners, setLearners] = useState([]);
  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState('');
  const [enrollForm, setEnrollForm] = useState({ learnerId: '', learnerName: '' });
  const [dayNotes, setDayNotes] = useState({});

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listCoursePlans();
      setPlans(res?.data || []);
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [onBanner]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const startNewCourse = async () => {
    setEditingId(null);
    setMode('edit');
    setForm({
      title: '20-Day Car Learner Roadmap',
      description: 'Structured daily driving plan with simulator, road signs, parking, slope, and city traffic progression.',
      courseType: 'CAR_LEARNER',
      vehicleType: 'CAR',
      totalDays: 20,
      status: 'DRAFT',
      days: [],
    });
    try {
      const res = await getCourseTemplate('CAR_LEARNER', 20);
      setForm((prev) => ({
        ...prev,
        days: res?.data?.days || [],
      }));
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    }
  };

  const applyTemplate = async () => {
    try {
      const res = await getCourseTemplate(form.courseType, form.totalDays);
      const days = res?.data?.days || [];
      setForm((prev) => ({
        ...prev,
        totalDays: days.length,
        vehicleType: form.courseType === 'TWO_WHEELER' ? 'SCOOTER' : 'CAR',
        days,
      }));
      onNotify?.(`Auto-filled ${days.length}-day syllabus template.`, 'success');
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    }
  };

  const openEditCourse = async (plan) => {
    setLoading(true);
    try {
      const res = await getCoursePlan(plan.id);
      const p = res?.data;
      setEditingId(p.id);
      setForm({
        title: p.title,
        description: p.description || '',
        courseType: p.course_type,
        vehicleType: p.vehicle_type,
        totalDays: p.days?.length || p.total_days,
        status: p.status,
        days: (p.days || []).map((d) => ({
          dayNumber: d.day_number,
          title: d.title,
          focusSkills: d.focus_skills || '',
          description: d.description || '',
          sessionType: d.session_type,
          durationMinutes: d.duration_minutes,
        })),
      });
      setMode('edit');
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const updateDay = (idx, field, value) => {
    setForm((prev) => {
      const next = [...prev.days];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, days: next };
    });
  };

  const addDay = () => {
    setForm((prev) => {
      if (prev.days.length >= 30) return prev;
      const nextNum = prev.days.length + 1;
      return {
        ...prev,
        totalDays: nextNum,
        days: [...prev.days, blankDay(nextNum, prev.vehicleType)],
      };
    });
  };

  const removeDay = (idx) => {
    setForm((prev) => {
      const filtered = prev.days
        .filter((_, i) => i !== idx)
        .map((d, i) => ({ ...d, dayNumber: i + 1 }));
      return { ...prev, totalDays: filtered.length, days: filtered };
    });
  };

  const saveCourse = async (statusOverride) => {
    const finalStatus = statusOverride || form.status;
    if (!form.title.trim()) {
      onBanner?.({ type: 'error', text: 'Course title is required.' });
      return;
    }
    if (!form.days.length) {
      onBanner?.({ type: 'error', text: 'Add at least 1 lesson day (or click Auto-fill Template).' });
      return;
    }
    setLoading(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        courseType: form.courseType,
        vehicleType: form.vehicleType,
        totalDays: form.days.length,
        status: finalStatus,
        days: form.days.map((d, idx) => ({
          dayNumber: idx + 1,
          title: d.title.trim() || `Day ${idx + 1}`,
          focusSkills: d.focusSkills || '',
          description: d.description || '',
          sessionType: d.sessionType,
          durationMinutes: Number(d.durationMinutes) || (form.vehicleType === 'SCOOTER' ? 30 : 45),
        })),
      };
      if (editingId) {
        await updateCoursePlan(editingId, payload);
        onNotify?.(`Course updated (${finalStatus}).`, 'success');
      } else {
        await createCoursePlan(payload);
        onNotify?.(`Course created (${finalStatus}).`, 'success');
      }
      setMode('list');
      await loadPlans();
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const togglePublish = async (plan) => {
    const nextStatus = plan.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    try {
      await updateCoursePlan(plan.id, { status: nextStatus });
      onNotify?.(`Course moved to ${nextStatus}.`, 'success');
      await loadPlans();
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    }
  };

  const removeCourse = async (plan) => {
    try {
      const res = await deleteCoursePlan(plan.id);
      onNotify?.(res?.data?.archived ? 'Course archived (has enrolled learners).' : 'Course deleted.', 'info');
      await loadPlans();
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    }
  };

  const openLearners = async (plan) => {
    setActivePlan(plan);
    setMode('learners');
    setLoading(true);
    try {
      const res = await getCourseLearners(plan.id);
      const list = res?.data || [];
      setLearners(list);
      setSelectedEnrollmentId(list[0]?.id || '');
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleEnrollLearner = async (e) => {
    e.preventDefault();
    if (!activePlan || !enrollForm.learnerId.trim() || !enrollForm.learnerName.trim()) return;
    try {
      await enrollInCoursePlan(activePlan.id, {
        learnerId: enrollForm.learnerId.trim(),
        learnerName: enrollForm.learnerName.trim(),
      });
      setEnrollForm({ learnerId: '', learnerName: '' });
      onNotify?.('Learner enrolled — Day 1 unlocked, Days 2+ locked.', 'success');
      await openLearners(activePlan);
      await loadPlans();
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    }
  };

  const handleDayAction = async (enrollmentId, dayNumber, action) => {
    const key = `${enrollmentId}-${dayNumber}`;
    try {
      const res = await updateLearnerDayStatus(enrollmentId, dayNumber, {
        action,
        instructorNotes: dayNotes[key] !== undefined ? dayNotes[key] : undefined,
      });
      const auto = res?.data?.autoUnlockedDay;
      if (action === 'COMPLETE') {
        onNotify?.(
          auto ? `Day ${dayNumber} completed — Day ${auto} unlocked!` : `Day ${dayNumber} completed!`,
          'success'
        );
      } else {
        onNotify?.(`Day ${dayNumber} marked ${action === 'UNLOCK' ? 'OPEN' : 'LOCKED'}.`, 'info');
      }
      await openLearners(activePlan);
    } catch (err) {
      onBanner?.({ type: 'error', text: err.message });
    }
  };

  const selectedLearner = learners.find((l) => l.id === selectedEnrollmentId) || learners[0] || null;

  /* ---- Mode: Course Builder Editor ---- */
  if (mode === 'edit') {
    return (
      <div className="fg-ops-panel">
        <div className="fg-ops-panel-head">
          <div>
            <h2 className="fg-ops-panel-title">{editingId ? 'Edit Course Syllabus' : 'Design New 10–30 Day Course'}</h2>
            <span className="fg-ops-panel-meta">Day 1 unlocks on start; each completed day automatically opens the next.</span>
          </div>
          <button type="button" className="fg-ops-btn" onClick={() => setMode('list')}>
            ← Back to Courses
          </button>
        </div>

        <div className="fg-ops-panel-body">
          <div className="fg-ops-form-grid">
            <div className="fg-ops-field">
              <label>Course Title *</label>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. 20-Day Car Learner Roadmap"
              />
            </div>
            <div className="fg-ops-field">
              <label>Course Type</label>
              <select
                value={form.courseType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    courseType: e.target.value,
                    vehicleType: e.target.value === 'TWO_WHEELER' ? 'SCOOTER' : 'CAR',
                  })
                }
              >
                <option value="CAR_LEARNER">Car Learner (20–30 days)</option>
                <option value="CAR_PLUS_LICENCE">Car + Licence (20–30 days)</option>
                <option value="TWO_WHEELER">Two-Wheeler Scooter (10 days)</option>
                <option value="REFRESHER">Refresher</option>
              </select>
            </div>
            <div className="fg-ops-field">
              <label>Total Days (1–30)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={form.totalDays}
                onChange={(e) => setForm({ ...form, totalDays: Number(e.target.value) })}
              />
            </div>
            <div className="fg-ops-field" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="fg-ops-btn" onClick={applyTemplate}>
                <Sparkles size={13} /> Auto-fill {form.totalDays}-Day Template
              </button>
            </div>
          </div>

          <div className="fg-ops-field" style={{ marginTop: 12 }}>
            <label>Course Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Explain what learners master over this course..."
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>Day-by-Day Syllabus ({form.days.length} days)</strong>
            <button
              type="button"
              className="fg-ops-btn is-sm"
              disabled={form.days.length >= 30}
              onClick={addDay}
            >
              <Plus size={13} /> Add Day
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {form.days.map((d, idx) => (
              <div
                key={`day-${idx}`}
                style={{
                  border: '1px solid #e5e7eb',
                  borderRadius: 6,
                  padding: 10,
                  background: '#fff',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '68px 1.6fr 130px 92px 1.2fr 36px', gap: 8, alignItems: 'center' }}>
                  <span className="fg-ops-tag" style={{ justifyContent: 'center' }}>
                    Day {idx + 1}
                  </span>
                  <input
                    value={d.title}
                    onChange={(e) => updateDay(idx, 'title', e.target.value)}
                    placeholder="Lesson title"
                    style={{ height: 32, padding: '0 8px', border: '1px solid #d1d5db', borderRadius: 4, fontSize: 13 }}
                  />
                  <select
                    value={d.sessionType}
                    onChange={(e) => updateDay(idx, 'sessionType', e.target.value)}
                    style={{ height: 32, padding: '0 6px', border: '1px solid #d1d5db', borderRadius: 4, fontSize: 12 }}
                  >
                    {SESSION_TYPES.map((t) => (
                      <option key={t} value={t}>{t.replace('_', ' ')}</option>
                    ))}
                  </select>
                  <select
                    value={d.durationMinutes}
                    onChange={(e) => updateDay(idx, 'durationMinutes', Number(e.target.value))}
                    style={{ height: 32, padding: '0 6px', border: '1px solid #d1d5db', borderRadius: 4, fontSize: 12 }}
                  >
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                  </select>
                  <input
                    value={d.focusSkills}
                    onChange={(e) => updateDay(idx, 'focusSkills', e.target.value)}
                    placeholder="Skills (e.g. Clutch, Hill start)"
                    style={{ height: 32, padding: '0 8px', border: '1px solid #d1d5db', borderRadius: 4, fontSize: 12 }}
                  />
                  <button
                    type="button"
                    className="fg-ops-btn is-sm"
                    style={{ padding: '0 8px', height: 32 }}
                    onClick={() => removeDay(idx)}
                    title="Remove day"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
            {!form.days.length && (
              <div className="fg-ops-empty-row" style={{ padding: 24, textAlign: 'center' }}>
                Click <strong>Auto-fill Template</strong> or <strong>Add Day</strong> to design this course.
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
            <button
              type="button"
              className="fg-ops-btn"
              disabled={loading}
              onClick={() => saveCourse('DRAFT')}
            >
              Save as Draft
            </button>
            <button
              type="button"
              className="fg-ops-btn is-primary"
              disabled={loading}
              onClick={() => saveCourse('PUBLISHED')}
            >
              Publish Course to Learners
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---- Mode: Learner Day-by-Day Lock / Unlock Manager ---- */
  if (mode === 'learners' && activePlan) {
    return (
      <div className="fg-ops-panel">
        <div className="fg-ops-panel-head">
          <div>
            <h2 className="fg-ops-panel-title">Day-wise Lock Control — {activePlan.title}</h2>
            <span className="fg-ops-panel-meta">
              Complete a day to auto-unlock the next, or manually Unlock / Lock any day.
            </span>
          </div>
          <button type="button" className="fg-ops-btn" onClick={() => setMode('list')}>
            ← Back to Courses
          </button>
        </div>

        <div className="fg-ops-panel-body">
          <form onSubmit={handleEnrollLearner} className="fg-ops-form-grid" style={{ marginBottom: 18, alignItems: 'flex-end' }}>
            <div className="fg-ops-field">
              <label>Enroll Learner ID</label>
              <input
                value={enrollForm.learnerId}
                onChange={(e) => setEnrollForm({ ...enrollForm, learnerId: e.target.value })}
                placeholder="User UUID / Learner ID"
              />
            </div>
            <div className="fg-ops-field">
              <label>Learner Name</label>
              <input
                value={enrollForm.learnerName}
                onChange={(e) => setEnrollForm({ ...enrollForm, learnerName: e.target.value })}
                placeholder="e.g. Aarav Joshi"
              />
            </div>
            <button type="submit" className="fg-ops-btn is-primary">
              <Plus size={13} /> Enroll Learner (Unlock Day 1)
            </button>
          </form>

          {learners.length === 0 ? (
            <div className="fg-ops-empty-row" style={{ padding: 24, textAlign: 'center' }}>
              No learners enrolled in this course yet. Use the form above or wait for learners/parents to join.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                {learners.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className={`fg-ops-btn is-sm ${selectedLearner?.id === l.id ? 'is-primary' : ''}`}
                    onClick={() => setSelectedEnrollmentId(l.id)}
                  >
                    {l.learner_name} ({l.completedCount}/{l.totalDays})
                  </button>
                ))}
              </div>

              {selectedLearner && (
                <>
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                      <strong>{selectedLearner.learner_name}</strong>
                      <span>
                        {selectedLearner.completedCount} / {selectedLearner.totalDays} days completed ({selectedLearner.progressPct}%)
                      </span>
                    </div>
                    <div style={{ height: 8, background: '#e5e7eb', borderRadius: 99, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${selectedLearner.progressPct}%`,
                          height: '100%',
                          background: '#EA580C',
                          transition: 'width 0.25s ease',
                        }}
                      />
                    </div>
                  </div>

                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead>
                        <tr>
                          <th>Day</th>
                          <th>Lesson Title</th>
                          <th>Type</th>
                          <th>Status</th>
                          <th>Instructor Note</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedLearner.days.map((d) => {
                          const noteKey = `${selectedLearner.id}-${d.day_number}`;
                          return (
                            <tr key={d.day_number}>
                              <td className="fg-ops-mono">Day {d.day_number}</td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{d.title}</div>
                                {d.focus_skills && (
                                  <div style={{ fontSize: 11, color: '#6b7280' }}>{d.focus_skills}</div>
                                )}
                              </td>
                              <td>{d.session_type.replace('_', ' ')}</td>
                              <td>
                                <span className={statusTagClass(d.status)}>
                                  {d.status === 'COMPLETED' && <CheckCircle2 size={11} />}
                                  {d.status === 'UNLOCKED' && <Unlock size={11} />}
                                  {d.status === 'LOCKED' && <Lock size={11} />}
                                  {d.status}
                                </span>
                              </td>
                              <td>
                                <input
                                  value={dayNotes[noteKey] ?? d.instructor_notes ?? ''}
                                  onChange={(e) => setDayNotes({ ...dayNotes, [noteKey]: e.target.value })}
                                  placeholder="Feedback note..."
                                  style={{ width: '100%', minWidth: 140, height: 28, padding: '0 6px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 4 }}
                                />
                              </td>
                              <td>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
                                  {d.status !== 'COMPLETED' && (
                                    <button
                                      type="button"
                                      className="fg-ops-btn is-primary is-sm"
                                      onClick={() => handleDayAction(selectedLearner.id, d.day_number, 'COMPLETE')}
                                    >
                                      Complete
                                    </button>
                                  )}
                                  {d.status === 'LOCKED' && (
                                    <button
                                      type="button"
                                      className="fg-ops-btn is-sm"
                                      onClick={() => handleDayAction(selectedLearner.id, d.day_number, 'UNLOCK')}
                                    >
                                      Unlock
                                    </button>
                                  )}
                                  {d.status !== 'LOCKED' && (
                                    <button
                                      type="button"
                                      className="fg-ops-btn is-sm"
                                      onClick={() => handleDayAction(selectedLearner.id, d.day_number, 'LOCK')}
                                    >
                                      Lock
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  /* ---- Mode: Course List ---- */
  return (
    <div className="fg-ops-panel">
      <div className="fg-ops-panel-head">
        <div>
          <h2 className="fg-ops-panel-title">Course Builder (10–30 Day Plans)</h2>
          <span className="fg-ops-panel-meta">
            Design structured day-by-day driving courses and control daily lock/unlock progression for each learner.
          </span>
        </div>
        <button type="button" className="fg-ops-btn is-primary" onClick={startNewCourse}>
          <Plus size={13} /> Design New Course
        </button>
      </div>

      <div className="fg-ops-panel-body">
        {loading ? (
          <div className="fg-ops-empty-row" style={{ padding: 24, textAlign: 'center' }}>Loading courses…</div>
        ) : plans.length === 0 ? (
          <div className="fg-ops-empty-row" style={{ padding: 32, textAlign: 'center' }}>
            <BookOpen size={20} style={{ marginBottom: 6, opacity: 0.6 }} />
            <div>No courses designed yet. Click <strong>Design New Course</strong> to create your 20–30 day syllabus!</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 14 }}>
            {plans.map((p) => (
              <div
                key={p.id}
                style={{
                  border: '1px solid #e5e7eb',
                  borderRadius: 6,
                  padding: 16,
                  background: '#fff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <strong style={{ fontSize: 15 }}>{p.title}</strong>
                  <span className={statusTagClass(p.status)}>{p.status}</span>
                </div>
                <div style={{ fontSize: 12, color: '#4b5563' }}>
                  {p.course_type.replace(/_/g, ' ')} · {p.vehicle_type} · <strong>{p.day_count || p.total_days} days</strong> ·{' '}
                  {p.enrolled_count || 0} learner(s)
                </div>
                {p.description && (
                  <p style={{ fontSize: 12, color: '#6b7280', margin: 0, lineHeight: 1.45 }}>{p.description}</p>
                )}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 6 }}>
                  <button type="button" className="fg-ops-btn is-sm" onClick={() => openEditCourse(p)}>
                    Edit Days
                  </button>
                  <button type="button" className="fg-ops-btn is-primary is-sm" onClick={() => openLearners(p)}>
                    <Users size={12} /> Learner Locks
                  </button>
                  <button type="button" className="fg-ops-btn is-sm" onClick={() => togglePublish(p)}>
                    {p.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    className="fg-ops-btn is-sm is-danger"
                    onClick={() => removeCourse(p)}
                    title="Delete or archive"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
