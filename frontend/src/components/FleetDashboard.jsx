import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  ExternalLink,
  Fuel,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import {
  addVehicleLog,
  createVehicle,
  dispatchBreakdownSwap,
  fileToDocumentPayload,
  getFleetAlerts,
  getVehicleDetails,
  listFleetOutbox,
  listSlots,
  listVehicleDocuments,
  listVehicles,
  reassignSlot,
  traceTrafficFine,
  updateVehicle,
  uploadVehicleDocument,
  verifyVehicleDocument,
} from '../lib/api.js';

const VEHICLE_DOC_FIELDS = [
  { key: 'RC', label: 'RC Book (Registration)' },
  { key: 'INSURANCE', label: 'Insurance Policy' },
  { key: 'PUC', label: 'PUC Certificate' },
  { key: 'FITNESS', label: 'Fitness Certificate' },
  { key: 'DUAL_CONTROL_PERMIT', label: 'Dual-Control Permit' },
];

const FLEET_TABS = [
  { id: 'fleet', label: 'Vehicles', icon: Car },
  { id: 'logs', label: 'Fuel & Service', icon: Fuel },
  { id: 'alerts', label: 'Alerts', icon: AlertTriangle },
  { id: 'dispatch', label: 'Breakdowns', icon: Wrench },
  { id: 'fines', label: 'Fine Trace', icon: ShieldAlert },
];

const LOG_TYPES = ['FUEL', 'SERVICE', 'REPAIR', 'INSURANCE', 'INSPECTION', 'FINE', 'BREAKDOWN'];

function fmtInr(val) {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function shortDate(d) {
  if (!d) return '—';
  return String(d).slice(0, 10);
}

function initials(name = '') {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('') || 'VM'
  );
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target - now) / 86400000);
}

function DateCell({ value, requiredDoc = false }) {
  if (!value) {
    return requiredDoc ? (
      <span className="fg-ops-missing">Missing</span>
    ) : (
      <span style={{ color: '#9ca3af' }}>—</span>
    );
  }
  const days = daysUntil(value);
  const cls =
    days !== null && days < 0
      ? 'fg-ops-tag is-bad'
      : days !== null && days <= 14
      ? 'fg-ops-tag is-warn'
      : '';
  return (
    <span className={cls || 'fg-ops-num'} title={days !== null ? `${days} day(s)` : ''}>
      {shortDate(value)}
    </span>
  );
}

export default function FleetDashboard({
  authUser,
  activeTab,
  gatewayOnline,
  onSelectTab,
  onGoHome,
  onLogout,
  onNotify,
}) {
  const tab = FLEET_TABS.some((t) => t.id === activeTab) ? activeTab : 'fleet';
  const currentTab = FLEET_TABS.find((t) => t.id === tab);

  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [banner, setBanner] = useState(null);

  const [vehicles, setVehicles] = useState([]);
  const [alertsData, setAlertsData] = useState({ vehicles: [], totalFlaggedVehicles: 0 });
  const [outbox, setOutbox] = useState([]);
  const [affectedSlots, setAffectedSlots] = useState([]);
  const [swapTargets, setSwapTargets] = useState({}); // slotId -> vehicleId

  // Selected vehicle detail panel
  const [selectedId, setSelectedId] = useState('');
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [selectedDocs, setSelectedDocs] = useState([]);
  const [regDocFiles, setRegDocFiles] = useState({});
  const [regDocNumbers, setRegDocNumbers] = useState({});
  const [uploadDocForm, setUploadDocForm] = useState({ docType: 'RC', docNumber: '', expiryDate: '', file: null });
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [editForm, setEditForm] = useState(null);

  // Add Vehicle form
  const [showAddForm, setShowAddForm] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({
    vehicleId: '',
    registrationNo: '',
    label: '',
    vehicleType: 'CAR',
    makeModel: '',
    transmission: 'MANUAL',
    dualControl: true,
    odometerKm: 0,
    insurancePolicyNo: '',
    insuranceExpiryDate: '',
    pucExpiryDate: '',
    fitnessExpiryDate: '',
    nextServiceDueDate: '',
    nextServiceDueKm: '',
  });

  // Add Log form
  const [logForm, setLogForm] = useState({
    vehicleId: '',
    logType: 'FUEL',
    logDate: todayStr(),
    costInr: '',
    odometerKm: '',
    fuelLiters: '',
    vendorOrStation: '',
    description: '',
    nextServiceDueDate: '',
    nextServiceDueKm: '',
  });

  // Breakdown form
  const [bdForm, setBdForm] = useState({
    vehicleId: '',
    date: todayStr(),
    reason: '',
    estimatedCostInr: 0,
    odometerKm: '',
  });
  const [bdResult, setBdResult] = useState(null);

  // Fine Trace form
  const [fineForm, setFineForm] = useState({
    vehicleId: '',
    timestamp: new Date().toISOString().slice(0, 16) + ':00+05:30',
    record: false,
    costInr: '',
    description: '',
  });
  const [fineResult, setFineResult] = useState(null);

  const loadDetail = useCallback(async (id) => {
    if (!id) {
      setSelectedDetail(null);
      setSelectedDocs([]);
      setEditForm(null);
      return;
    }
    try {
      const [res, dRes] = await Promise.all([
        getVehicleDetails(id),
        listVehicleDocuments(id).catch(() => ({ data: [] })),
      ]);
      const data = res?.data || null;
      setSelectedDetail(data);
      setSelectedDocs(dRes?.data || []);
      if (data?.vehicle) {
        const v = data.vehicle;
        setEditForm({
          label: v.label || '',
          status: v.status || 'AVAILABLE',
          odometerKm: v.odometer_km ?? 0,
          insurancePolicyNo: v.insurance_policy_no || '',
          insuranceExpiryDate: shortDate(v.insurance_expiry_date) === '—' ? '' : shortDate(v.insurance_expiry_date),
          pucExpiryDate: shortDate(v.puc_expiry_date) === '—' ? '' : shortDate(v.puc_expiry_date),
          fitnessExpiryDate: shortDate(v.fitness_expiry_date) === '—' ? '' : shortDate(v.fitness_expiry_date),
          nextServiceDueDate: shortDate(v.next_service_due_date) === '—' ? '' : shortDate(v.next_service_due_date),
          nextServiceDueKm: v.next_service_due_km ?? '',
        });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setBanner(null);
    try {
      const [vRes, aRes] = await Promise.all([
        listVehicles(),
        getFleetAlerts().catch(() => ({ data: { vehicles: [], totalFlaggedVehicles: 0 } })),
      ]);
      const vList = vRes?.data || [];
      setVehicles(vList);
      setAlertsData(aRes?.data || { vehicles: [], totalFlaggedVehicles: 0 });

      if (vList.length && !logForm.vehicleId) {
        setLogForm((p) => ({ ...p, vehicleId: vList[0].vehicle_id }));
      }
      if (vList.length && !bdForm.vehicleId) {
        setBdForm((p) => ({ ...p, vehicleId: vList[0].vehicle_id }));
      }
      if (vList.length && !fineForm.vehicleId) {
        setFineForm((p) => ({ ...p, vehicleId: vList[0].vehicle_id }));
      }

      if (tab === 'dispatch') {
        const [sRes, oRes] = await Promise.all([
          listSlots({ status: 'NEEDS_SUBSTITUTE' }).catch(() => ({ data: [] })),
          listFleetOutbox().catch(() => ({ data: [] })),
        ]);
        setAffectedSlots(sRes?.data || []);
        setOutbox(oRes?.data || []);
      } else if (tab === 'logs') {
        const target = logForm.vehicleId || (vList[0] && vList[0].vehicle_id);
        if (target) await loadDetail(target);
      } else if (tab === 'fleet' && selectedId) {
        await loadDetail(selectedId);
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load fleet data.' });
    } finally {
      setLoading(false);
    }
  }, [tab, selectedId, logForm.vehicleId, bdForm.vehicleId, fineForm.vehicleId, loadDetail]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // --- Handlers ---
  const handleUploadVehicleDoc = async (e) => {
    e.preventDefault();
    if (!selectedDetail?.vehicle?.vehicle_id || !uploadDocForm.file) {
      setBanner({ type: 'error', text: 'Select a file (JPG, PNG, WEBP, or PDF) to upload.' });
      return;
    }
    setBanner(null);
    setUploadingDoc(true);
    try {
      const payload = await fileToDocumentPayload(uploadDocForm.file, uploadDocForm.docType, {
        docNumber: uploadDocForm.docNumber || undefined,
        expiryDate: uploadDocForm.expiryDate || undefined,
      });
      await uploadVehicleDocument(selectedDetail.vehicle.vehicle_id, payload);
      setUploadDocForm({ docType: 'RC', docNumber: '', expiryDate: '', file: null });
      setBanner({ type: 'ok', text: `${payload.docType.replace(/_/g, ' ')} uploaded to Cloudinary.` });
      await loadDetail(selectedDetail.vehicle.vehicle_id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleVerifyVehicleDoc = async (docId, verified) => {
    try {
      await verifyVehicleDocument(docId, verified);
      onNotify?.(`Vehicle document ${verified ? 'verified' : 'marked pending'}.`);
      if (selectedDetail?.vehicle?.vehicle_id) {
        await loadDetail(selectedDetail.vehicle.vehicle_id);
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleCreateVehicle = async (e) => {
    e.preventDefault();
    setBanner(null);
    try {
      const payload = {
        vehicleId: vehicleForm.vehicleId.trim().toUpperCase(),
        registrationNo: vehicleForm.registrationNo.trim().toUpperCase(),
        label: vehicleForm.label.trim(),
        vehicleType: vehicleForm.vehicleType,
        transmission: vehicleForm.transmission,
        dualControl: Boolean(vehicleForm.dualControl),
        odometerKm: Number(vehicleForm.odometerKm || 0),
      };
      if (vehicleForm.makeModel.trim()) payload.makeModel = vehicleForm.makeModel.trim();
      if (vehicleForm.insurancePolicyNo.trim()) payload.insurancePolicyNo = vehicleForm.insurancePolicyNo.trim();
      if (vehicleForm.insuranceExpiryDate) payload.insuranceExpiryDate = vehicleForm.insuranceExpiryDate;
      if (vehicleForm.pucExpiryDate) payload.pucExpiryDate = vehicleForm.pucExpiryDate;
      if (vehicleForm.fitnessExpiryDate) payload.fitnessExpiryDate = vehicleForm.fitnessExpiryDate;
      if (vehicleForm.nextServiceDueDate) payload.nextServiceDueDate = vehicleForm.nextServiceDueDate;
      if (vehicleForm.nextServiceDueKm !== '') payload.nextServiceDueKm = Number(vehicleForm.nextServiceDueKm);

      await createVehicle(payload);

      // Upload any attached RC / Insurance / PUC / Fitness / Permit files straight to Cloudinary
      const docEntries = Object.entries(regDocFiles).filter(([, file]) => Boolean(file));
      const expiryMap = {
        INSURANCE: vehicleForm.insuranceExpiryDate || undefined,
        PUC: vehicleForm.pucExpiryDate || undefined,
        FITNESS: vehicleForm.fitnessExpiryDate || undefined,
      };
      let uploadedCount = 0;
      const failedDocs = [];
      for (const [docType, file] of docEntries) {
        try {
          const docPayload = await fileToDocumentPayload(file, docType, {
            docNumber: regDocNumbers[docType] || (docType === 'INSURANCE' ? vehicleForm.insurancePolicyNo : undefined),
            expiryDate: expiryMap[docType],
          });
          await uploadVehicleDocument(payload.vehicleId, docPayload);
          uploadedCount += 1;
        } catch (docErr) {
          failedDocs.push(`${docType}: ${docErr.message}`);
        }
      }

      const suffix = docEntries.length
        ? ` · ${uploadedCount}/${docEntries.length} document(s) uploaded to Cloudinary${failedDocs.length ? ` (failed: ${failedDocs.join('; ')})` : ''}`
        : '';
      setBanner({
        type: failedDocs.length ? 'error' : 'ok',
        text: `Registered ${payload.vehicleId} (${payload.registrationNo})${suffix}.`,
      });
      setRegDocFiles({});
      setRegDocNumbers({});
      setShowAddForm(false);
      setVehicleForm({
        vehicleId: '',
        registrationNo: '',
        label: '',
        vehicleType: 'CAR',
        makeModel: '',
        transmission: 'MANUAL',
        dualControl: true,
        odometerKm: 0,
        insurancePolicyNo: '',
        insuranceExpiryDate: '',
        pucExpiryDate: '',
        fitnessExpiryDate: '',
        nextServiceDueDate: '',
        nextServiceDueKm: '',
      });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleToggleVehicleActive = async () => {
    const v = selectedDetail?.vehicle;
    if (!v) return;
    const isDeactivating = v.status !== 'RETIRED';
    const nextStatus = isDeactivating ? 'RETIRED' : 'AVAILABLE';
    setBanner(null);
    try {
      await updateVehicle(v.vehicle_id, { status: nextStatus });
      setBanner({
        type: 'ok',
        text: isDeactivating
          ? `${v.vehicle_id} (${v.label}) deactivated (status set to RETIRED — blocked from new bookings).`
          : `${v.vehicle_id} (${v.label}) reactivated and set to AVAILABLE.`,
      });
      await loadAll();
      await loadDetail(v.vehicle_id);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleUpdateVehicle = async (e) => {
    e.preventDefault();
    if (!selectedId || !editForm) return;
    setBanner(null);
    try {
      const payload = {
        label: editForm.label.trim(),
        status: editForm.status,
        odometerKm: Number(editForm.odometerKm || 0),
        insurancePolicyNo: editForm.insurancePolicyNo.trim() || undefined,
        insuranceExpiryDate: editForm.insuranceExpiryDate || null,
        pucExpiryDate: editForm.pucExpiryDate || null,
        fitnessExpiryDate: editForm.fitnessExpiryDate || null,
        nextServiceDueDate: editForm.nextServiceDueDate || null,
        nextServiceDueKm: editForm.nextServiceDueKm === '' ? null : Number(editForm.nextServiceDueKm),
      };
      await updateVehicle(selectedId, payload);
      setBanner({ type: 'ok', text: `Updated ${selectedId} paperwork and status.` });
      await loadAll();
      await loadDetail(selectedId);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleAddLog = async (e) => {
    e.preventDefault();
    if (!logForm.vehicleId) {
      setBanner({ type: 'error', text: 'Select a vehicle first.' });
      return;
    }
    setBanner(null);
    try {
      const payload = {
        logType: logForm.logType,
        logDate: logForm.logDate,
        costInr: Number(logForm.costInr || 0),
      };
      if (logForm.odometerKm !== '') payload.odometerKm = Number(logForm.odometerKm);
      if (logForm.fuelLiters !== '') payload.fuelLiters = Number(logForm.fuelLiters);
      if (logForm.vendorOrStation.trim()) payload.vendorOrStation = logForm.vendorOrStation.trim();
      if (logForm.description.trim()) payload.description = logForm.description.trim();
      if (logForm.nextServiceDueDate) payload.nextServiceDueDate = logForm.nextServiceDueDate;
      if (logForm.nextServiceDueKm !== '') payload.nextServiceDueKm = Number(logForm.nextServiceDueKm);

      await addVehicleLog(logForm.vehicleId, payload);
      setBanner({
        type: 'ok',
        text: `Logged ${logForm.logType} (${fmtInr(logForm.costInr)}) for ${logForm.vehicleId}.${
          logForm.logType === 'SERVICE' ? ' Vehicle status restored to AVAILABLE if under repair.' : ''
        }`,
      });
      setLogForm((p) => ({
        ...p,
        costInr: '',
        odometerKm: '',
        fuelLiters: '',
        vendorOrStation: '',
        description: '',
        nextServiceDueDate: '',
        nextServiceDueKm: '',
      }));
      await loadAll();
      await loadDetail(logForm.vehicleId);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleReportBreakdown = async (e) => {
    e.preventDefault();
    if (!bdForm.vehicleId) return;
    setBanner(null);
    setBdResult(null);
    try {
      const payload = {
        date: bdForm.date,
        reason: bdForm.reason.trim() || 'Vehicle breakdown reported',
        estimatedCostInr: Number(bdForm.estimatedCostInr || 0),
      };
      if (bdForm.odometerKm !== '') payload.odometerKm = Number(bdForm.odometerKm);
      const res = await dispatchBreakdownSwap(bdForm.vehicleId, payload);
      setBdResult(res?.data || null);
      setBanner({
        type: 'ok',
        text: `Breakdown logged for ${bdForm.vehicleId}. Affected lessons dispatched to Scheduling.`,
      });
      setBdForm((p) => ({ ...p, reason: '', estimatedCostInr: 0, odometerKm: '' }));
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleReassignSlot = async (slotId) => {
    const newVehicleId = swapTargets[slotId];
    if (!newVehicleId) {
      setBanner({ type: 'error', text: 'Select a replacement vehicle first.' });
      return;
    }
    setBanner(null);
    try {
      await reassignSlot(slotId, {
        vehicleId: newVehicleId,
        reason: 'Swapped due to vehicle breakdown',
      });
      onNotify?.(`Slot reassigned to ${newVehicleId}.`);
      setBanner({ type: 'ok', text: `Slot reassigned to ${newVehicleId}.` });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const handleTraceFine = async (e) => {
    e.preventDefault();
    if (!fineForm.vehicleId || !fineForm.timestamp) return;
    setBanner(null);
    setFineResult(null);
    try {
      const res = await traceTrafficFine(fineForm.vehicleId, fineForm.timestamp, {
        record: fineForm.record,
        costInr: fineForm.costInr,
        description: fineForm.description,
      });
      setFineResult(res?.data || null);
      if (fineForm.record && res?.data?.recordedLog) {
        onNotify?.(`Fine logged & attributed for ${fineForm.vehicleId}.`);
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  };

  const openVehicle = (id) => {
    setSelectedId(id);
    onSelectTab('fleet');
    loadDetail(id);
  };

  const carsCount = vehicles.filter((v) => v.vehicle_type === 'CAR').length;
  const scootersCount = vehicles.filter((v) => v.vehicle_type === 'SCOOTER').length;
  const availableCount = vehicles.filter((v) => v.status === 'AVAILABLE').length;
  const repeatCount = vehicles.filter((v) => Number(v.breakdown_count || 0) >= 2).length;
  const totalRunningCost = vehicles.reduce((s, v) => s + Number(v.total_running_cost_inr || 0), 0);
  const availableVehicles = vehicles.filter((v) => v.status === 'AVAILABLE');

  return (
    <div className="fg-ops">
      {/* Sidebar */}
      <aside className={`fg-ops-sb ${menuOpen ? 'is-open' : ''}`}>
        <div className="fg-ops-brand">
          <span className="fg-ops-mark">FG</span>
          <span className="fg-ops-wordmark">FIRSTGEAR</span>
          <span className="fg-ops-env">Fleet</span>
          <button
            type="button"
            className="fg-ops-menu-btn"
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        <nav className="fg-ops-nav" aria-label="Vehicle manager navigation">
          <div className="fg-ops-nav-label">Operations</div>
          {FLEET_TABS.map((t) => {
            const Icon = t.icon;
            const alertBadge = t.id === 'alerts' && (alertsData.totalFlaggedVehicles || 0) > 0;
            return (
              <button
                key={t.id}
                type="button"
                className={`fg-ops-nav-btn ${tab === t.id ? 'is-active' : ''}`}
                onClick={() => {
                  onSelectTab(t.id);
                  setMenuOpen(false);
                }}
              >
                <Icon size={15} />
                <span>{t.label}</span>
                {alertBadge && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: '#ea580c',
                      color: '#fff',
                    }}
                  >
                    {alertsData.totalFlaggedVehicles}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="fg-ops-sb-foot">
          <div className="fg-ops-user">
            <span className="fg-ops-avatar">{initials(authUser.name)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="fg-ops-user-name">{authUser.name}</div>
              <div className="fg-ops-user-mail">Vehicle Manager</div>
            </div>
          </div>
          <div className="fg-ops-sb-actions">
            <button type="button" className="fg-ops-sb-btn" onClick={onLogout}>
              <LogOut size={12} /> Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="fg-ops-main">
        <header className="fg-ops-topbar">
          <div className="fg-ops-crumb">
            <span className="fg-ops-crumb-root">FirstGear Fleet</span>
            <span className="fg-ops-crumb-sep">/</span>
            <h1 className="fg-ops-crumb-cur">{currentTab?.label}</h1>
          </div>
          <div className="fg-ops-top-right">
            <span className={`fg-ops-status ${gatewayOnline ? 'is-live' : ''}`}>
              <span className="fg-ops-status-dot" />
              {gatewayOnline ? 'Live' : 'Offline'}
            </span>
            <button type="button" className="fg-ops-btn" onClick={loadAll} disabled={loading}>
              <RefreshCw size={13} />
              <span>{loading ? 'Syncing' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        <main className="fg-ops-body">
          {banner && (
            <div
              className={`fg-ops-alert ${
                banner.type === 'error' ? 'is-error' : banner.type === 'ok' ? 'is-ok' : ''
              }`}
              role="alert"
            >
              <AlertTriangle size={14} />
              <span>{banner.text}</span>
            </div>
          )}

          {/* ================= 1. VEHICLES REGISTRY ================= */}
          {tab === 'fleet' && (
            <>
              <section className="fg-ops-strip">
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Total Fleet</span>
                  <span className="fg-ops-cell-val">{vehicles.length}</span>
                  <span className="fg-ops-cell-sub">{carsCount} cars · {scootersCount} scooters</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Available</span>
                  <span className="fg-ops-cell-val">{availableCount}</span>
                  <span className="fg-ops-cell-sub">{vehicles.length - availableCount} in garage / down</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Flagged Alerts</span>
                  <span className={`fg-ops-cell-val ${alertsData.totalFlaggedVehicles > 0 ? 'is-accent' : ''}`}>
                    {alertsData.totalFlaggedVehicles || 0}
                  </span>
                  <span className="fg-ops-cell-sub">{repeatCount} repeat-breakdown vehicle(s)</span>
                </div>
                <div className="fg-ops-cell">
                  <span className="fg-ops-cell-label">Running Costs</span>
                  <span className="fg-ops-cell-val">{fmtInr(totalRunningCost)}</span>
                  <span className="fg-ops-cell-sub">Fuel, service, repairs &amp; fines</span>
                </div>
              </section>

              <div className="fg-ops-toolbar">
                <span className="fg-ops-panel-meta">
                  Papers, expiry dates, odometer &amp; breakdowns in one registry.
                </span>
                <button
                  type="button"
                  className="fg-ops-btn is-primary"
                  onClick={() => setShowAddForm((p) => !p)}
                >
                  {showAddForm ? <X size={13} /> : <Plus size={13} />}
                  {showAddForm ? 'Close Form' : 'Add Vehicle'}
                </button>
              </div>

              {showAddForm && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">Register Vehicle &amp; Paperwork</h2>
                    <span className="fg-ops-panel-meta">Target fleet: 12 dual-control cars, 6 scooters</span>
                  </div>
                  <div className="fg-ops-panel-body">
                    <form className="fg-ops-form-stack" onSubmit={handleCreateVehicle}>
                      <div className="fg-ops-form-grid">
                        <div className="fg-ops-field">
                          <label>Vehicle ID *</label>
                          <input className="fg-ops-input" placeholder="CAR-07" value={vehicleForm.vehicleId} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleId: e.target.value })} required />
                        </div>
                        <div className="fg-ops-field">
                          <label>Reg. Number *</label>
                          <input className="fg-ops-input" placeholder="MH-12-FG-1007" value={vehicleForm.registrationNo} onChange={(e) => setVehicleForm({ ...vehicleForm, registrationNo: e.target.value })} required />
                        </div>
                        <div className="fg-ops-field">
                          <label>Label *</label>
                          <input className="fg-ops-input" placeholder="Car 7 — Swift" value={vehicleForm.label} onChange={(e) => setVehicleForm({ ...vehicleForm, label: e.target.value })} required />
                        </div>
                        <div className="fg-ops-field">
                          <label>Type</label>
                          <select className="fg-ops-select" value={vehicleForm.vehicleType} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleType: e.target.value })}>
                            <option value="CAR">Car</option>
                            <option value="SCOOTER">Scooter</option>
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Make / Model</label>
                          <input className="fg-ops-input" placeholder="Maruti Swift VXi" value={vehicleForm.makeModel} onChange={(e) => setVehicleForm({ ...vehicleForm, makeModel: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>Transmission</label>
                          <select className="fg-ops-select" value={vehicleForm.transmission} onChange={(e) => setVehicleForm({ ...vehicleForm, transmission: e.target.value })}>
                            <option value="MANUAL">Manual</option>
                            <option value="AUTOMATIC">Automatic</option>
                          </select>
                        </div>
                        <div className="fg-ops-field">
                          <label>Odometer (km)</label>
                          <input type="number" min="0" className="fg-ops-input" value={vehicleForm.odometerKm} onChange={(e) => setVehicleForm({ ...vehicleForm, odometerKm: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>Insurance Policy #</label>
                          <input className="fg-ops-input" placeholder="POL-99881" value={vehicleForm.insurancePolicyNo} onChange={(e) => setVehicleForm({ ...vehicleForm, insurancePolicyNo: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>Insurance Expiry</label>
                          <input type="date" className="fg-ops-input" value={vehicleForm.insuranceExpiryDate} onChange={(e) => setVehicleForm({ ...vehicleForm, insuranceExpiryDate: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>PUC Expiry</label>
                          <input type="date" className="fg-ops-input" value={vehicleForm.pucExpiryDate} onChange={(e) => setVehicleForm({ ...vehicleForm, pucExpiryDate: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>Fitness Expiry</label>
                          <input type="date" className="fg-ops-input" value={vehicleForm.fitnessExpiryDate} onChange={(e) => setVehicleForm({ ...vehicleForm, fitnessExpiryDate: e.target.value })} />
                        </div>
                        <div className="fg-ops-field">
                          <label>Next Service Due</label>
                          <input type="date" className="fg-ops-input" value={vehicleForm.nextServiceDueDate} onChange={(e) => setVehicleForm({ ...vehicleForm, nextServiceDueDate: e.target.value })} />
                        </div>
                      </div>

                      {/* Vehicle Documents (RC, Insurance, PUC, Fitness, Permit -> Cloudinary) */}
                      <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 12, marginTop: 4 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8, color: '#111827' }}>
                          Vehicle Documents (optional — uploaded to Cloudinary · JPG, PNG, WEBP, PDF · max 5 MB)
                        </div>
                        <div className="fg-ops-form-grid">
                          {VEHICLE_DOC_FIELDS.map((df) => (
                            <div key={df.key} className="fg-ops-field" style={{ border: '1px solid #e5e7eb', borderRadius: 6, padding: 8, background: '#f9fafb' }}>
                              <label>{df.label}</label>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                onChange={(e) =>
                                  setRegDocFiles((prev) => ({ ...prev, [df.key]: e.target.files?.[0] || null }))
                                }
                              />
                              <input
                                className="fg-ops-input"
                                placeholder={`${df.key} number (optional)`}
                                value={regDocNumbers[df.key] || ''}
                                onChange={(e) =>
                                  setRegDocNumbers((prev) => ({ ...prev, [df.key]: e.target.value }))
                                }
                                style={{ marginTop: 4, height: 30, fontSize: 12 }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                          <input type="checkbox" checked={vehicleForm.dualControl} onChange={(e) => setVehicleForm({ ...vehicleForm, dualControl: e.target.checked })} />
                          Dual-control brake fitted
                        </label>
                        <button type="submit" className="fg-ops-btn is-primary">Save Vehicle</button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Fleet Registry</h2>
                  <span className="fg-ops-panel-meta">{vehicles.length} vehicles</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Vehicle</th>
                        <th>Reg No</th>
                        <th>Status</th>
                        <th>Insurance</th>
                        <th>PUC</th>
                        <th>Next Service</th>
                        <th className="is-r">Odo</th>
                        <th className="is-r">Breaks</th>
                        <th className="is-r">Cost</th>
                        <th className="is-r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vehicles.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="fg-ops-empty-row">
                            No vehicles registered yet. Click &ldquo;Add Vehicle&rdquo; above.
                          </td>
                        </tr>
                      ) : (
                        vehicles.map((v) => (
                          <tr
                            key={v.vehicle_id}
                            style={selectedId === v.vehicle_id ? { background: '#fff7ed' } : undefined}
                          >
                            <td>
                              <strong>{v.vehicle_id}</strong>
                              <div className="fg-ops-panel-meta">
                                {v.label} · {v.vehicle_type}{v.dual_control ? ' · Dual' : ''}
                              </div>
                            </td>
                            <td className="fg-ops-mono">{v.registration_no}</td>
                            <td>
                              <span
                                className={`fg-ops-tag ${
                                  v.status === 'AVAILABLE'
                                    ? 'is-ok'
                                    : v.status === 'MAINTENANCE'
                                    ? 'is-warn'
                                    : 'is-bad'
                                }`}
                              >
                                {v.status}
                              </span>
                            </td>
                            <td><DateCell value={v.insurance_expiry_date} requiredDoc /></td>
                            <td><DateCell value={v.puc_expiry_date} requiredDoc /></td>
                            <td><DateCell value={v.next_service_due_date} /></td>
                            <td className="is-r">{Number(v.odometer_km || 0).toLocaleString()} km</td>
                            <td className="is-r">
                              {v.breakdown_count}
                              {Number(v.breakdown_count) >= 2 && (
                                <span className="fg-ops-tag is-bad" style={{ marginLeft: 5 }}>Repeat</span>
                              )}
                            </td>
                            <td className="is-r"><strong>{fmtInr(v.total_running_cost_inr)}</strong></td>
                            <td className="is-r">
                              <button
                                type="button"
                                className="fg-ops-btn is-sm"
                                onClick={() => {
                                  setSelectedId(v.vehicle_id);
                                  loadDetail(v.vehicle_id);
                                }}
                              >
                                Manage
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Selected Vehicle Paperwork & Cost History */}
              {selectedDetail?.vehicle && editForm && (
                <div className="fg-ops-panel">
                  <div className="fg-ops-panel-head">
                    <h2 className="fg-ops-panel-title">
                      {selectedDetail.vehicle.vehicle_id} — {selectedDetail.vehicle.label}
                    </h2>
                    <div className="fg-ops-toolbar-group">
                      <button
                        type="button"
                        className="fg-ops-btn is-sm"
                        onClick={() => {
                          setLogForm((p) => ({ ...p, vehicleId: selectedDetail.vehicle.vehicle_id }));
                          onSelectTab('logs');
                        }}
                      >
                        <Fuel size={12} /> Log Fuel / Service
                      </button>
                      <button
                        type="button"
                        className={`fg-ops-btn is-sm ${selectedDetail.vehicle.status === 'RETIRED' ? 'is-primary' : 'is-danger'}`}
                        onClick={handleToggleVehicleActive}
                      >
                        {selectedDetail.vehicle.status === 'RETIRED' ? (
                          <>
                            <CheckCircle2 size={12} /> Reactivate Vehicle
                          </>
                        ) : (
                          <>
                            <X size={12} /> Deactivate Vehicle
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        className="fg-ops-btn is-sm"
                        onClick={() => { setSelectedId(''); setSelectedDetail(null); setEditForm(null); }}
                      >
                        <X size={12} /> Close
                      </button>
                    </div>
                  </div>

                  <div className="fg-ops-strip" style={{ borderRadius: 0, borderLeft: 'none', borderRight: 'none', borderTop: 'none' }}>
                    <div className="fg-ops-cell">
                      <span className="fg-ops-cell-label">Fuel</span>
                      <span className="fg-ops-cell-val is-sm">{fmtInr(selectedDetail.costBreakdown?.fuel)}</span>
                    </div>
                    <div className="fg-ops-cell">
                      <span className="fg-ops-cell-label">Maintenance</span>
                      <span className="fg-ops-cell-val is-sm">{fmtInr(selectedDetail.costBreakdown?.maintenance)}</span>
                    </div>
                    <div className="fg-ops-cell">
                      <span className="fg-ops-cell-label">Insurance</span>
                      <span className="fg-ops-cell-val is-sm">{fmtInr(selectedDetail.costBreakdown?.insurance)}</span>
                    </div>
                    <div className="fg-ops-cell">
                      <span className="fg-ops-cell-label">Fines</span>
                      <span className="fg-ops-cell-val is-sm">{fmtInr(selectedDetail.costBreakdown?.fines)}</span>
                    </div>
                  </div>

                  <div className="fg-ops-panel-body" style={{ borderBottom: '1px solid #e5e7eb' }}>
                    <form className="fg-ops-form-grid" onSubmit={handleUpdateVehicle}>
                      <div className="fg-ops-field">
                        <label>Status</label>
                        <select className="fg-ops-select" value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                          <option value="AVAILABLE">AVAILABLE</option>
                          <option value="MAINTENANCE">MAINTENANCE</option>
                          <option value="BREAKDOWN">BREAKDOWN</option>
                          <option value="RETIRED">RETIRED</option>
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Odometer (km)</label>
                        <input type="number" min="0" className="fg-ops-input" value={editForm.odometerKm} onChange={(e) => setEditForm({ ...editForm, odometerKm: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Insurance Policy #</label>
                        <input className="fg-ops-input" value={editForm.insurancePolicyNo} onChange={(e) => setEditForm({ ...editForm, insurancePolicyNo: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Insurance Expiry</label>
                        <input type="date" className="fg-ops-input" value={editForm.insuranceExpiryDate} onChange={(e) => setEditForm({ ...editForm, insuranceExpiryDate: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>PUC Expiry</label>
                        <input type="date" className="fg-ops-input" value={editForm.pucExpiryDate} onChange={(e) => setEditForm({ ...editForm, pucExpiryDate: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Fitness Expiry</label>
                        <input type="date" className="fg-ops-input" value={editForm.fitnessExpiryDate} onChange={(e) => setEditForm({ ...editForm, fitnessExpiryDate: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Next Service Date</label>
                        <input type="date" className="fg-ops-input" value={editForm.nextServiceDueDate} onChange={(e) => setEditForm({ ...editForm, nextServiceDueDate: e.target.value })} />
                      </div>
                      <button type="submit" className="fg-ops-btn is-primary">Update Vehicle</button>
                    </form>
                  </div>

                  {/* Vehicle Document Vault (RC, Insurance, PUC, Fitness, Permit) */}
                  <div className="fg-ops-panel-body" style={{ borderTop: '1px solid #e5e7eb' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                      <strong style={{ fontSize: 13 }}>Vehicle Documents ({selectedDocs.length})</strong>
                      <span className="fg-ops-panel-meta">Stored on Cloudinary</span>
                    </div>
                    <div className="fg-ops-table-wrap" style={{ marginBottom: 12 }}>
                      <table className="fg-ops-table">
                        <thead>
                          <tr>
                            <th>Document</th>
                            <th>Number</th>
                            <th>Expiry</th>
                            <th>Status</th>
                            <th className="is-r">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedDocs.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="fg-ops-empty-row"><div className="fg-ops-empty"><div className="fg-ops-empty-title">No vehicle documents uploaded yet.</div><div className="fg-ops-empty-hint">Upload RC, Insurance, or PUC below to store them on Cloudinary.</div></div></td>
                            </tr>
                          ) : (
                            selectedDocs.map((doc) => {
                              const url = doc.storage_path || doc.storagePath || '';
                              const isUrl = /^https?:\/\//i.test(url);
                              return (
                                <tr key={doc.id}>
                                  <td>
                                    <strong>{(doc.doc_type || '').replace(/_/g, ' ')}</strong>
                                    <div style={{ fontSize: 11.5, color: '#6b7280' }}>{doc.file_name}</div>
                                  </td>
                                  <td className="fg-ops-mono">{doc.doc_number || '—'}</td>
                                  <td>
                                    <DateCell value={doc.expiry_date} />
                                    {doc.expiryStatus && doc.expiryStatus !== 'NO_EXPIRY' && (
                                      <div style={{ fontSize: 10.5, color: doc.expiryStatus === 'EXPIRED' ? '#dc2626' : '#6b7280' }}>
                                        {doc.expiryStatus.replace(/_/g, ' ')}
                                      </div>
                                    )}
                                  </td>
                                  <td>
                                    <span className={`fg-ops-tag ${doc.verified ? 'is-ok' : 'is-warn'}`}>
                                      {doc.verified ? 'Verified' : 'Pending'}
                                    </span>
                                  </td>
                                  <td className="is-r">
                                    <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                      {isUrl ? (
                                        <a href={url} target="_blank" rel="noopener noreferrer" className="fg-ops-btn is-sm" style={{ textDecoration: 'none' }}>
                                          <ExternalLink size={12} /> View
                                        </a>
                                      ) : (
                                        <span className="fg-ops-tag">No preview</span>
                                      )}
                                      <button type="button" className="fg-ops-btn is-sm" onClick={() => handleVerifyVehicleDoc(doc.id, !doc.verified)}>
                                        <CheckCircle2 size={12} /> {doc.verified ? 'Unverify' : 'Verify'}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    <form className="fg-ops-form-grid" onSubmit={handleUploadVehicleDoc} style={{ alignItems: 'flex-end' }}>
                      <div className="fg-ops-field">
                        <label>Document Type</label>
                        <select className="fg-ops-select" value={uploadDocForm.docType} onChange={(e) => setUploadDocForm({ ...uploadDocForm, docType: e.target.value })}>
                          {VEHICLE_DOC_FIELDS.map((df) => (
                            <option key={df.key} value={df.key}>{df.label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Doc / Policy #</label>
                        <input className="fg-ops-input" value={uploadDocForm.docNumber} onChange={(e) => setUploadDocForm({ ...uploadDocForm, docNumber: e.target.value })} placeholder="Optional" />
                      </div>
                      <div className="fg-ops-field">
                        <label>Expiry Date</label>
                        <input type="date" className="fg-ops-input" value={uploadDocForm.expiryDate} onChange={(e) => setUploadDocForm({ ...uploadDocForm, expiryDate: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>File (JPG/PNG/WEBP/PDF)</label>
                        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setUploadDocForm({ ...uploadDocForm, file: e.target.files?.[0] || null })} />
                      </div>
                      <button type="submit" className="fg-ops-btn is-primary" disabled={uploadingDoc}>
                        {uploadingDoc ? 'Uploading…' : 'Upload Doc'}
                      </button>
                    </form>
                  </div>

                  <div className="fg-ops-table-wrap">
                    <table className="fg-ops-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Type</th>
                          <th>Description / Attribution</th>
                          <th>Vendor</th>
                          <th className="is-r">Odo</th>
                          <th className="is-r">Cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedDetail.logs || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="fg-ops-empty-row"><div className="fg-ops-empty"><div className="fg-ops-empty-title">No logs recorded for this vehicle yet.</div><div className="fg-ops-empty-hint">Add fuel, service, repair, or fine entries from the Fuel &amp; Service tab.</div></div></td>
                          </tr>
                        ) : (
                          selectedDetail.logs.map((l) => (
                            <tr key={l.id}>
                              <td className="fg-ops-num">{shortDate(l.log_date)}</td>
                              <td><span className="fg-ops-tag">{l.log_type}</span></td>
                              <td>
                                {l.description || '—'}
                                {l.attributed_instructor_name && (
                                  <div className="fg-ops-panel-meta">
                                    Driver: {l.attributed_instructor_name} / {l.attributed_learner_name || '—'}
                                  </div>
                                )}
                              </td>
                              <td>{l.vendor_or_station || '—'}</td>
                              <td className="is-r">{l.odometer_km ? `${l.odometer_km} km` : '—'}</td>
                              <td className="is-r"><strong>{fmtInr(l.cost_inr)}</strong></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ================= 2. FUEL, SERVICE & MAINTENANCE LOGS ================= */}
          {tab === 'logs' && (
            <>
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Add Fuel, Service or Cost Entry</h2>
                  <span className="fg-ops-panel-meta">Logging SERVICE auto-sets status back to AVAILABLE</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-stack" onSubmit={handleAddLog}>
                    <div className="fg-ops-form-grid">
                      <div className="fg-ops-field">
                        <label>Vehicle *</label>
                        <select
                          className="fg-ops-select"
                          value={logForm.vehicleId}
                          onChange={(e) => {
                            const id = e.target.value;
                            setLogForm({ ...logForm, vehicleId: id });
                            loadDetail(id);
                          }}
                          required
                        >
                          <option value="">Select vehicle...</option>
                          {vehicles.map((v) => (
                            <option key={v.vehicle_id} value={v.vehicle_id}>
                              {v.vehicle_id} — {v.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Log Type</label>
                        <select className="fg-ops-select" value={logForm.logType} onChange={(e) => setLogForm({ ...logForm, logType: e.target.value })}>
                          {LOG_TYPES.map((lt) => (
                            <option key={lt} value={lt}>{lt}</option>
                          ))}
                        </select>
                      </div>
                      <div className="fg-ops-field">
                        <label>Date *</label>
                        <input type="date" className="fg-ops-input" value={logForm.logDate} onChange={(e) => setLogForm({ ...logForm, logDate: e.target.value })} required />
                      </div>
                      <div className="fg-ops-field">
                        <label>Cost (₹)</label>
                        <input type="number" min="0" step="0.01" className="fg-ops-input" placeholder="0" value={logForm.costInr} onChange={(e) => setLogForm({ ...logForm, costInr: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Odometer (km)</label>
                        <input type="number" min="0" className="fg-ops-input" placeholder="Optional" value={logForm.odometerKm} onChange={(e) => setLogForm({ ...logForm, odometerKm: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Fuel (Liters)</label>
                        <input type="number" min="0" step="0.01" className="fg-ops-input" placeholder="FUEL only" value={logForm.fuelLiters} onChange={(e) => setLogForm({ ...logForm, fuelLiters: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Vendor / Station</label>
                        <input className="fg-ops-input" placeholder="HPCL FC Road" value={logForm.vendorOrStation} onChange={(e) => setLogForm({ ...logForm, vendorOrStation: e.target.value })} />
                      </div>
                      <div className="fg-ops-field">
                        <label>Next Service Date</label>
                        <input type="date" className="fg-ops-input" value={logForm.nextServiceDueDate} onChange={(e) => setLogForm({ ...logForm, nextServiceDueDate: e.target.value })} />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                      <div className="fg-ops-field" style={{ flex: 1 }}>
                        <label>Notes / Description</label>
                        <input className="fg-ops-input" placeholder="e.g. Full tank petrol / 10k km oil change" value={logForm.description} onChange={(e) => setLogForm({ ...logForm, description: e.target.value })} />
                      </div>
                      <button type="submit" className="fg-ops-btn is-primary">
                        <Plus size={13} /> Save Log
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">
                    {logForm.vehicleId ? `History — ${logForm.vehicleId}` : 'Vehicle Log History'}
                  </h2>
                  <span className="fg-ops-panel-meta">
                    Total: {fmtInr(selectedDetail?.costBreakdown?.total)}
                  </span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th>Vendor</th>
                        <th>Notes</th>
                        <th className="is-r">Fuel</th>
                        <th className="is-r">Odo</th>
                        <th className="is-r">Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedDetail?.logs || []).length === 0 ? (
                        <tr>
                          <td colSpan={7} className="fg-ops-empty-row">
                            No logs yet for the selected vehicle.
                          </td>
                        </tr>
                      ) : (
                        selectedDetail.logs.map((l) => (
                          <tr key={l.id}>
                            <td className="fg-ops-num">{shortDate(l.log_date)}</td>
                            <td><span className="fg-ops-tag">{l.log_type}</span></td>
                            <td>{l.vendor_or_station || '—'}</td>
                            <td>{l.description || '—'}</td>
                            <td className="is-r">{l.fuel_liters ? `${l.fuel_liters} L` : '—'}</td>
                            <td className="is-r">{l.odometer_km ? `${l.odometer_km} km` : '—'}</td>
                            <td className="is-r"><strong>{fmtInr(l.cost_inr)}</strong></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ================= 3. EXPIRY & REPEAT-BREAKDOWN ALERTS ================= */}
          {tab === 'alerts' && (
            <div className="fg-ops-panel">
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">Paperwork, Service &amp; Reliability Alerts</h2>
                <span className="fg-ops-panel-meta">
                  Checked {alertsData.checkedDate || todayStr()} · {alertsData.totalFlaggedVehicles || 0} flagged
                </span>
              </div>
              <div className="fg-ops-table-wrap">
                <table className="fg-ops-table">
                  <thead>
                    <tr>
                      <th>Vehicle</th>
                      <th>Status</th>
                      <th>Alerts</th>
                      <th className="is-r">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(alertsData.vehicles || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="fg-ops-empty-row">
                          No expiring documents, overdue services, or repeat breakdowns.
                        </td>
                      </tr>
                    ) : (
                      alertsData.vehicles.map((item) => (
                        <tr key={item.vehicleId}>
                          <td>
                            <strong>{item.vehicleId}</strong> — {item.label}
                            <div className="fg-ops-mono">{item.registrationNo}</div>
                          </td>
                          <td>
                            <span className={`fg-ops-tag ${item.status === 'AVAILABLE' ? 'is-ok' : 'is-bad'}`}>
                              {item.status}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {(item.alerts || []).map((al, i) => (
                                <span
                                  key={i}
                                  className={`fg-ops-tag ${
                                    al.severity === 'CRITICAL' || al.severity === 'HIGH'
                                      ? 'is-bad'
                                      : 'is-warn'
                                  }`}
                                  style={{ alignSelf: 'flex-start' }}
                                >
                                  {al.message}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="is-r">
                            <button
                              type="button"
                              className="fg-ops-btn is-sm"
                              onClick={() => openVehicle(item.vehicleId)}
                            >
                              Update Papers
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 4. BREAKDOWNS & LESSON REASSIGNMENT ================= */}
          {tab === 'dispatch' && (
            <>
              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Report Breakdown (&ldquo;Car won&rsquo;t start&rdquo;)</h2>
                  <span className="fg-ops-panel-meta">Flags vehicle &amp; alerts Scheduling immediately</span>
                </div>
                <div className="fg-ops-panel-body">
                  <form className="fg-ops-form-grid" onSubmit={handleReportBreakdown}>
                    <div className="fg-ops-field">
                      <label>Vehicle *</label>
                      <select
                        className="fg-ops-select"
                        value={bdForm.vehicleId}
                        onChange={(e) => setBdForm({ ...bdForm, vehicleId: e.target.value })}
                        required
                      >
                        <option value="">Select vehicle...</option>
                        {vehicles.map((v) => (
                          <option key={v.vehicle_id} value={v.vehicle_id}>
                            {v.vehicle_id} — {v.label} ({v.status})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="fg-ops-field">
                      <label>Date *</label>
                      <input type="date" className="fg-ops-input" value={bdForm.date} onChange={(e) => setBdForm({ ...bdForm, date: e.target.value })} required />
                    </div>
                    <div className="fg-ops-field">
                      <label>Est. Cost (₹)</label>
                      <input type="number" min="0" className="fg-ops-input" value={bdForm.estimatedCostInr} onChange={(e) => setBdForm({ ...bdForm, estimatedCostInr: e.target.value })} />
                    </div>
                    <div className="fg-ops-field">
                      <label>Odometer (km)</label>
                      <input type="number" min="0" className="fg-ops-input" placeholder="Optional" value={bdForm.odometerKm} onChange={(e) => setBdForm({ ...bdForm, odometerKm: e.target.value })} />
                    </div>
                    <div className="fg-ops-field" style={{ gridColumn: 'span 3' }}>
                      <label>Issue / Reason *</label>
                      <input className="fg-ops-input" placeholder="e.g. Battery dead at learner gate (6:15 AM)" value={bdForm.reason} onChange={(e) => setBdForm({ ...bdForm, reason: e.target.value })} required />
                    </div>
                    <button type="submit" className="fg-ops-btn is-primary">
                      Dispatch Breakdown
                    </button>
                  </form>

                  {bdResult && (
                    <div className="fg-ops-alert" style={{ marginTop: 12 }}>
                      <span>
                        <strong>Dispatched:</strong> {bdResult.vehicle?.vehicle_id} marked BREAKDOWN
                        (total breakdowns: {bdResult.vehicle?.breakdown_count}). Scheduling status:{' '}
                        <code>{bdResult.schedulingDispatch?.status || 'sent'}</code>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Affected Lessons Needing Replacement Car</h2>
                  <span className="fg-ops-panel-meta">{affectedSlots.length} slot(s)</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr>
                        <th>Date / Time</th>
                        <th>Learner</th>
                        <th>Instructor</th>
                        <th>Broken Vehicle</th>
                        <th>Replacement Car</th>
                        <th className="is-r">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {affectedSlots.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="fg-ops-empty-row">
                            No lesson slots currently flagged NEEDS_SUBSTITUTE.
                          </td>
                        </tr>
                      ) : (
                        affectedSlots.map((slot) => (
                          <tr key={slot.id}>
                            <td className="fg-ops-num">
                              {shortDate(slot.slot_date)} {String(slot.start_time || '').slice(0, 5)}
                            </td>
                            <td>{slot.learner_name || slot.learner_id}</td>
                            <td>{slot.instructor_name || slot.instructor_id}</td>
                            <td className="fg-ops-mono">{slot.vehicle_id}</td>
                            <td>
                              <select
                                className="fg-ops-select"
                                style={{ width: 170, height: 28 }}
                                value={swapTargets[slot.id] || ''}
                                onChange={(e) => setSwapTargets({ ...swapTargets, [slot.id]: e.target.value })}
                              >
                                <option value="">Select available...</option>
                                {availableVehicles
                                  .filter((v) => v.vehicle_id !== slot.vehicle_id)
                                  .map((v) => (
                                    <option key={v.vehicle_id} value={v.vehicle_id}>
                                      {v.vehicle_id} — {v.label}
                                    </option>
                                  ))}
                              </select>
                            </td>
                            <td className="is-r">
                              <button
                                type="button"
                                className="fg-ops-btn is-primary is-sm"
                                onClick={() => handleReassignSlot(slot.id)}
                              >
                                Swap Car
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="fg-ops-panel">
                <div className="fg-ops-panel-head">
                  <h2 className="fg-ops-panel-title">Recent Fleet Dispatch Events</h2>
                  <span className="fg-ops-panel-meta">{outbox.length} event(s)</span>
                </div>
                <div className="fg-ops-table-wrap">
                  <table className="fg-ops-table">
                    <thead>
                      <tr><th>Time</th><th>Event</th><th>Vehicle / Target</th></tr>
                    </thead>
                    <tbody>
                      {outbox.length === 0 ? (
                        <tr><td colSpan={3} className="fg-ops-empty-row"><div className="fg-ops-empty"><div className="fg-ops-empty-title">No dispatch events yet.</div><div className="fg-ops-empty-hint">Reported vehicle breakdowns and slot swaps will appear here automatically.</div></div></td></tr>
                      ) : (
                        outbox.slice(0, 15).map((ev) => (
                          <tr key={ev.id}>
                            <td className="fg-ops-num">{new Date(ev.created_at).toLocaleString()}</td>
                            <td className="fg-ops-mono">{ev.event_type}</td>
                            <td className="fg-ops-mono">{ev.aggregate_id}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ================= 5. TRAFFIC FINE ATTRIBUTION ================= */}
          {tab === 'fines' && (
            <div className="fg-ops-panel">
              <div className="fg-ops-panel-head">
                <h2 className="fg-ops-panel-title">Traffic Fine Attribution</h2>
                <span className="fg-ops-panel-meta">Matches timestamp against lesson slots</span>
              </div>
              <div className="fg-ops-panel-body">
                <form className="fg-ops-form-stack" onSubmit={handleTraceFine}>
                  <div className="fg-ops-form-grid">
                    <div className="fg-ops-field">
                      <label>Vehicle *</label>
                      <select
                        className="fg-ops-select"
                        value={fineForm.vehicleId}
                        onChange={(e) => setFineForm({ ...fineForm, vehicleId: e.target.value })}
                        required
                      >
                        <option value="">Select vehicle...</option>
                        {vehicles.map((v) => (
                          <option key={v.vehicle_id} value={v.vehicle_id}>
                            {v.vehicle_id} — {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="fg-ops-field" style={{ gridColumn: 'span 2' }}>
                      <label>Fine Timestamp (ISO 8601) *</label>
                      <input
                        className="fg-ops-input"
                        placeholder="2026-12-26T07:15:00+05:30"
                        value={fineForm.timestamp}
                        onChange={(e) => setFineForm({ ...fineForm, timestamp: e.target.value })}
                        required
                      />
                    </div>
                    <div className="fg-ops-field">
                      <label>Fine Amount (₹, optional)</label>
                      <input
                        type="number"
                        min="0"
                        className="fg-ops-input"
                        placeholder="e.g. 500"
                        value={fineForm.costInr}
                        onChange={(e) => setFineForm({ ...fineForm, costInr: e.target.value })}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                      <input
                        type="checkbox"
                        checked={fineForm.record}
                        onChange={(e) => setFineForm({ ...fineForm, record: e.target.checked })}
                      />
                      Also record &amp; attribute this fine in vehicle cost logs
                    </label>
                    <button type="submit" className="fg-ops-btn is-primary">
                      <Search size={13} /> Trace Driver
                    </button>
                  </div>
                </form>

                {fineResult && (
                  <div
                    className={`fg-ops-alert ${fineResult.trace?.matched ? 'is-ok' : ''}`}
                    style={{ marginTop: 14 }}
                  >
                    <span>
                      {fineResult.trace?.matched ? (
                        <>
                          <strong>Driver matched:</strong>{' '}
                          {fineResult.trace.driverRecord?.instructorName} (Instructor) with learner{' '}
                          {fineResult.trace.driverRecord?.learnerName} on{' '}
                          {fineResult.trace.driverRecord?.slotDate}{' '}
                          {fineResult.trace.driverRecord?.startTime}.
                          {fineResult.recordedLog && ' Fine saved to vehicle_logs.'}
                        </>
                      ) : (
                        'No lesson slot matched that vehicle and timestamp.'
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
