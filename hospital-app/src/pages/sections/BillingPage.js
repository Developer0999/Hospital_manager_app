import React, { useEffect, useMemo, useState } from "react";
import {
  getAppointmentsByHospital,
  getCustomersByHospital,
  getUsersByRole,
  ManualBillingAPI,
  updateAppointment,
} from "../../api";
import {
  PageTitle, Card, Field, Modal, Table, StatusBadge,
  inputStyle, btnPrimary, btnSuccess, btnInfo, btnWarning, btnDanger, statsGrid,
} from "../../components/UI";

const formatMoney = (value) => `₹${(Number(value) || 0).toLocaleString("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));

const createEmptyLine = () => ({
  key: `${Date.now()}-${Math.random()}`,
  description: "",
  amount: "",
});

const suggestedTreatments = [
  { description: "Tooth Cleaning", amount: "2000" },
  { description: "Tooth Polish", amount: "1500" },
];

export default function BillingPage({ session }) {
  const canEditBills = session.role === "DOCTOR" || session.role === "HOSPITAL_ADMIN";
  const [appts, setAppts] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [manualBills, setManualBills] = useState([]);
  const [search, setSearch] = useState("");
  const [manualSearch, setManualSearch] = useState("");
  const [patientQuery, setPatientQuery] = useState("");
  const [showPatientSuggestions, setShowPatientSuggestions] = useState(false);
  const [showManualBilling, setShowManualBilling] = useState(false);
  const [savingManualBill, setSavingManualBill] = useState(false);
  const [editingManualBillId, setEditingManualBillId] = useState(null);
  const [editingAppointmentBill, setEditingAppointmentBill] = useState(null);
  const [appointmentBillDraft, setAppointmentBillDraft] = useState({ summary: "", fees: "" });
  const [manualDraft, setManualDraft] = useState({
    patientId: "",
    doctorId: "",
    gstApplicable: false,
    gstRate: "0",
    items: [createEmptyLine()],
  });

  const ensureCanEditBills = () => {
    if (canEditBills) return true;
    alert("Only doctors and hospital admins can edit bills.");
    return false;
  };

  const getAppointmentVisitDetails = (appointment) => {
    const sessionLabel = appointment.sessionNumber ? `Session ${appointment.sessionNumber}` : "";
    return [sessionLabel, appointment.visitType].filter(Boolean).join(" / ") || "—";
  };

  const load = async () => {
    try {
      const response = await getAppointmentsByHospital(session.hospitalId);
      setAppts(response.data || []);
    } catch (error) {
      alert(`Could not load appointment bills: ${error.response?.data?.message || error.message}`);
    }

    try {
      const response = await ManualBillingAPI.byHospital(session.hospitalId);
      setManualBills(response.data || []);
    } catch (error) {
      alert(`Could not load manual bills: ${error.response?.data?.message || error.message}`);
    }
  };

  useEffect(() => {
    load();
    getCustomersByHospital(session.hospitalId)
      .then((response) => setPatients(response.data || []))
      .catch((error) => alert(`Could not load patients: ${error.response?.data?.message || error.message}`));
    getUsersByRole(session.hospitalId, "DOCTOR")
      .then((response) => setDoctors((response.data || []).filter((doctor) => doctor.active)))
      .catch((error) => alert(`Could not load doctors: ${error.response?.data?.message || error.message}`));
  // eslint-disable-next-line
  }, [session.hospitalId]);

  const totalRevenue = appts.reduce((sum, appointment) => sum + (Number(appointment.fees) || 0), 0) +
    manualBills.reduce((sum, bill) => sum + (Number(bill.totalAmount) || 0), 0);
  const collected = appts.filter((appointment) => appointment.status === "Completed")
    .reduce((sum, appointment) => sum + (Number(appointment.fees) || 0), 0);
  const pending = totalRevenue - collected;

  const billStatus = (appointment) => appointment.status === "Completed"
    ? "Paid"
    : appointment.status === "Cancelled" ? "Cancelled" : "Pending";

  const billBadge = (appointment) => {
    const status = billStatus(appointment);
    const colors = { Paid: "#198754", Pending: "#fd7e14", Cancelled: "#dc3545" };
    return (
      <span style={{
        padding: "4px 12px",
        borderRadius: 20,
        background: colors[status] || "#6c757d",
        color: "#fff",
        fontSize: 12,
      }}>{status}</span>
    );
  };

  const markPaid = async (appointment) => {
    try {
      await updateAppointment(appointment.appointmentId, { ...appointment, status: "Completed" });
      await load();
    } catch (error) {
      alert(`Could not mark appointment paid: ${error.response?.data?.message || error.message}`);
    }
  };

  const filteredAppointments = appts.filter((appointment) =>
    `${appointment.patientName || ""} ${appointment.doctorName || ""}`
      .toLowerCase().includes(search.trim().toLowerCase())
  );
  const filteredManualBills = useMemo(() => manualBills.filter((bill) =>
    `${bill.invoiceNumber || ""} ${bill.patientName || ""} ${bill.doctorName || ""} ${(bill.items || []).map((item) => item.description).join(" ")}`
      .toLowerCase().includes(manualSearch.trim().toLowerCase())
  ), [manualBills, manualSearch]);
  const patientSuggestions = patients.filter((patient) => {
    const query = patientQuery.trim().toLowerCase();
    return query.length >= 2 && (
      String(patient.custName || "").toLowerCase().includes(query) ||
      String(patient.custContact || "").toLowerCase().includes(query)
    );
  }).slice(0, 8);

  const draftSubtotal = manualDraft.items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const draftGstRate = Number(manualDraft.gstRate) || 0;
  const draftGstAmount = manualDraft.gstApplicable
    ? Number((draftSubtotal * draftGstRate / 100).toFixed(2))
    : 0;
  const draftTotal = draftSubtotal + draftGstAmount;

  const summaryCards = [
    { label: "Total Revenue", value: formatMoney(totalRevenue), color: "#198754" },
    { label: "Collected", value: formatMoney(collected), color: "#0d6efd" },
    { label: "Pending", value: formatMoney(pending), color: "#fd7e14" },
    { label: "Total Bills", value: appts.length + manualBills.length, color: "#8b5cf6" },
  ];

  const openManualBilling = () => {
    setEditingManualBillId(null);
    setManualDraft({
      patientId: "",
      doctorId: "",
      gstApplicable: false,
      gstRate: "0",
      items: [createEmptyLine()],
    });
    setPatientQuery("");
    setShowPatientSuggestions(false);
    setShowManualBilling(true);
  };

  const openManualBillEdit = (bill) => {
    if (!ensureCanEditBills()) return;
    const patient = patients.find((item) => String(item.custId) === String(bill.patientId));
    setEditingManualBillId(bill.id);
    setManualDraft({
      patientId: String(bill.patientId || ""),
      doctorId: String(bill.doctorId || ""),
      gstApplicable: Boolean(bill.gstApplicable),
      gstRate: String(bill.gstRate ?? 0),
      items: (bill.items || []).map((item) => ({
        ...item,
        key: `${bill.id}-${item.description}-${Math.random()}`,
        amount: String(item.amount ?? ""),
      })),
    });
    setPatientQuery(patient
      ? `${patient.custName}${patient.custContact ? ` — ${patient.custContact}` : ""}`
      : bill.patientName || "");
    setShowPatientSuggestions(false);
    setShowManualBilling(true);
  };

  const closeManualBilling = () => {
    if (savingManualBill) return;
    setShowManualBilling(false);
    setEditingManualBillId(null);
    setShowPatientSuggestions(false);
  };

  const searchManualPatient = (value) => {
    setPatientQuery(value);
    setShowPatientSuggestions(true);
    setManualDraft((current) => ({ ...current, patientId: "" }));
  };

  const selectManualPatient = (patient) => {
    setManualDraft((current) => ({ ...current, patientId: String(patient.custId) }));
    setPatientQuery(`${patient.custName}${patient.custContact ? ` — ${patient.custContact}` : ""}`);
    setShowPatientSuggestions(false);
  };

  const addSuggestedTreatment = (suggestion) => {
    setManualDraft((current) => ({
      ...current,
      items: [...current.items, { ...suggestion, key: createEmptyLine().key }],
    }));
  };

  const updateLine = (key, field, value) => {
    setManualDraft((current) => ({
      ...current,
      items: current.items.map((item) => item.key === key ? { ...item, [field]: value } : item),
    }));
  };

  const saveManualBill = async () => {
    if (editingManualBillId && !ensureCanEditBills()) return;
    if (!manualDraft.patientId) {
      alert("Select a patient before creating a bill.");
      return;
    }
    if (!manualDraft.doctorId) {
      alert("Select a doctor before creating a bill.");
      return;
    }
    if (!manualDraft.items.length || manualDraft.items.some((item) =>
      !item.description.trim() || !(Number(item.amount) > 0)
    )) {
      alert("Enter a treatment summary and a charge greater than zero for every row.");
      return;
    }
    if (manualDraft.gstApplicable && (draftGstRate < 0 || draftGstRate > 100)) {
      alert("Enter a GST rate between 0 and 100 percent.");
      return;
    }

    setSavingManualBill(true);
    try {
      const request = {
        patientId: Number(manualDraft.patientId),
        doctorId: Number(manualDraft.doctorId),
        items: manualDraft.items.map((item) => ({
          description: item.description.trim(),
          amount: Number(item.amount),
        })),
        gstApplicable: manualDraft.gstApplicable,
        gstRate: manualDraft.gstApplicable ? draftGstRate : 0,
      };
      const response = editingManualBillId
        ? await ManualBillingAPI.update(session.hospitalId, editingManualBillId, request)
        : await ManualBillingAPI.create(session.hospitalId, request);
      setManualBills((current) => editingManualBillId
        ? current.map((bill) => bill.id === editingManualBillId ? response.data : bill)
        : [response.data, ...current]);
      setShowManualBilling(false);
      setEditingManualBillId(null);
    } catch (error) {
      alert(`Could not create manual bill: ${error.response?.data?.message || error.message}`);
    } finally {
      setSavingManualBill(false);
    }
  };

  const formatAppointmentInvoiceNumber = (appointmentId) => {
    const sequence = Number(appointmentId) || 0;
    let letterValue = Math.floor(sequence / 10000);
    const prefix = ["A", "A", "A", "A"];
    for (let index = prefix.length - 1; index >= 1; index -= 1) {
      prefix[index] = String.fromCharCode(65 + (letterValue % 26));
      letterValue = Math.floor(letterValue / 26);
    }
    return `${prefix.join("")}${String(sequence % 10000).padStart(4, "0")}`;
  };

  const printInvoice = (bill) => {
    const hospital = session.hospitalInfo || session;
    const address = [hospital.address, hospital.city, hospital.state, hospital.pincode].filter(Boolean).join(", ");
    const logo = String(hospital.logo || "");
    const safeLogo = /^(data:image\/|https?:\/\/|\/)/i.test(logo) ? logo : "";
    const items = (bill.items || []).map((item) => `
      <tr><td>${escapeHtml(item.description)}</td><td class="amount">${escapeHtml(formatMoney(item.amount))}</td></tr>
    `).join("");
    const gstRow = bill.gstApplicable
      ? `<tr><td>GST (${escapeHtml(bill.gstRate)}%)</td><td class="amount">${escapeHtml(formatMoney(bill.gstAmount))}</td></tr>`
      : "";
    const printWindow = window.open("", "_blank", "width=900,height=800");
    if (!printWindow) {
      alert("Allow pop-ups to print this bill.");
      return;
    }

    printWindow.document.write(`<!doctype html>
      <html><head><title>${escapeHtml(bill.invoiceNumber)}</title>
      <style>
        *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172033;margin:0;padding:32px}
        .invoice{max-width:780px;margin:0 auto}.header{display:flex;align-items:center;gap:18px;border-bottom:2px solid #1e293b;padding-bottom:18px}
        .logo{width:88px;height:88px;object-fit:contain}.hospital{flex:1}.hospital h1{margin:0 0 6px;font-size:23px}
        .muted{color:#64748b;font-size:13px;line-height:1.6}.details{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:24px 0}
        .details div{padding:12px;background:#f8fafc;border-radius:8px}.details strong{display:block;color:#64748b;font-size:11px;text-transform:uppercase;margin-bottom:4px}
        table{width:100%;border-collapse:collapse;margin:18px 0}th,td{text-align:left;padding:11px;border-bottom:1px solid #e2e8f0}
        th{background:#f8fafc;color:#475569}.amount{text-align:right;white-space:nowrap}.totals{width:min(360px,100%);margin:18px 0 0 auto}
        .grand td{font-weight:bold;font-size:17px;border-top:2px solid #172033}.footer{margin-top:42px;text-align:center;color:#64748b;font-size:12px}
        @media print{body{padding:0}.invoice{max-width:none}}
      </style></head><body><main class="invoice">
        <header class="header">
          ${safeLogo ? `<img class="logo" src="${escapeHtml(safeLogo)}" alt="Hospital logo">` : ""}
          <div class="hospital"><h1>${escapeHtml(hospital.hospitalName || session.hospitalName || "Hospital")}</h1>
            ${address ? `<div class="muted">${escapeHtml(address)}</div>` : ""}
            <div class="muted">${escapeHtml(hospital.contactNo || "")}${hospital.email ? ` · ${escapeHtml(hospital.email)}` : ""}</div>
            ${hospital.gstNo ? `<div class="muted">GSTIN: ${escapeHtml(hospital.gstNo)}</div>` : ""}
          </div>
          <strong>INVOICE</strong>
        </header>
        <section class="details">
          <div><strong>Invoice number</strong>${escapeHtml(bill.invoiceNumber)}</div>
          <div><strong>Bill date</strong>${escapeHtml(bill.billDate || "")}</div>
          <div><strong>Patient</strong>${escapeHtml(bill.patientName)}${bill.patientContact ? `<br>${escapeHtml(bill.patientContact)}` : ""}<br>ID: ${escapeHtml(bill.patientId || "—")}</div>
          <div><strong>Doctor</strong>${escapeHtml(bill.doctorName || "—")}${bill.doctorSpecialization ? `<br>${escapeHtml(bill.doctorSpecialization)}` : ""}${bill.doctorContact ? `<br>${escapeHtml(bill.doctorContact)}` : ""}</div>
          ${bill.visitDetails ? `<div><strong>Session / Visit Type</strong>${escapeHtml(bill.visitDetails)}</div>` : ""}
        </section>
        <table><thead><tr><th>Treatment summary</th><th class="amount">Charge</th></tr></thead><tbody>${items}</tbody></table>
        <table class="totals"><tbody>
          <tr><td>Subtotal</td><td class="amount">${escapeHtml(formatMoney(bill.subtotal))}</td></tr>
          ${gstRow}
          <tr class="grand"><td>Total amount</td><td class="amount">${escapeHtml(formatMoney(bill.totalAmount))}</td></tr>
        </tbody></table>
        <footer class="footer">Thank you for choosing ${escapeHtml(hospital.hospitalName || session.hospitalName || "our hospital")}.</footer>
      </main><script>window.onload=()=>window.print();</script></body></html>`);
    printWindow.document.close();
  };

  const printAppointmentBill = (appointment) => {
    const patient = patients.find((item) => String(item.custId) === String(appointment.customerId));
    const doctor = doctors.find((item) => String(item.userId) === String(appointment.doctorId));
    const subtotal = Number(appointment.fees) || 0;
    printInvoice({
      invoiceNumber: formatAppointmentInvoiceNumber(appointment.appointmentId),
      billDate: appointment.appointmentDate || "",
      patientId: appointment.customerId,
      patientName: appointment.patientName || patient?.custName || "—",
      patientContact: patient?.custContact || appointment.custContact || "",
      doctorName: appointment.doctorName || doctor?.userName || "—",
      doctorSpecialization: doctor?.specialization || appointment.department || "",
      doctorContact: doctor?.contact || "",
      visitDetails: getAppointmentVisitDetails(appointment),
      items: [{
        description: appointment.billingSummary || appointment.visitType || appointment.department || "Consultation",
        amount: subtotal,
      }],
      subtotal,
      gstApplicable: false,
      gstRate: 0,
      gstAmount: 0,
      totalAmount: subtotal,
    });
  };

  const openAppointmentBillEdit = (appointment) => {
    if (!ensureCanEditBills()) return;
    setEditingAppointmentBill(appointment);
    setAppointmentBillDraft({
      summary: appointment.billingSummary || appointment.visitType || appointment.department || "Consultation",
      fees: String(appointment.fees ?? ""),
    });
  };

  const saveAppointmentBill = async () => {
    if (!ensureCanEditBills()) return;
    if (!editingAppointmentBill) return;
    if (!appointmentBillDraft.summary.trim() || !(Number(appointmentBillDraft.fees) > 0)) {
      alert("Enter a treatment summary and a charge greater than zero.");
      return;
    }
    try {
      const response = await updateAppointment(editingAppointmentBill.appointmentId, {
        ...editingAppointmentBill,
        billingSummary: appointmentBillDraft.summary.trim(),
        fees: Number(appointmentBillDraft.fees),
      });
      setAppts((current) => current.map((appointment) =>
        appointment.appointmentId === editingAppointmentBill.appointmentId ? response.data : appointment
      ));
      setEditingAppointmentBill(null);
    } catch (error) {
      alert(`Could not update appointment bill: ${error.response?.data?.message || error.message}`);
    }
  };

  return (
    <div>
      <PageTitle icon="💳" title="Billing" subtitle="Patient billing and payment overview" />

      <div style={statsGrid}>
        {summaryCards.map((card) => (
          <div key={card.label} style={{
            background: "#fff",
            borderRadius: 14,
            padding: 20,
            boxShadow: "0 2px 10px rgba(0,0,0,0.07)",
            textAlign: "center",
            borderTop: `4px solid ${card.color}`,
          }}>
            <div style={{ fontSize: 24, fontWeight: "bold" }}>{card.value}</div>
            <div style={{ color: "#64748b", marginTop: 6, fontSize: 13 }}>{card.label}</div>
          </div>
        ))}
      </div>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, color: "#1e293b", fontSize: 18 }}>Manual bills</h2>
            <div style={{ color: "#64748b", fontSize: 13, marginTop: 4 }}>Create an itemized treatment invoice for a patient.</div>
          </div>
          <button style={btnPrimary} onClick={openManualBilling}>+ Manual Billing</button>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
          <input
            value={manualSearch}
            onChange={(event) => setManualSearch(event.target.value)}
            placeholder="Search invoice, patient, treatment..."
            style={{ ...inputStyle, flex: "1 1 260px", maxWidth: 420 }}
          />
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse" }}>
            <thead><tr style={{ background: "#f8fafc" }}>
              {["Invoice", "Patient", "Doctor", "Date", "Treatment summary and charges", "Total", "Action"].map((heading) => (
                <th key={heading} style={{ textAlign: "left", padding: 10, borderBottom: "1px solid #e2e8f0", color: "#475569", fontSize: 12 }}>{heading}</th>
              ))}
            </tr></thead>
            <tbody>
              {filteredManualBills.length === 0 ? (
                <tr><td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#64748b" }}>No manual bills yet.</td></tr>
              ) : filteredManualBills.map((bill) => (
                <tr key={bill.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                  <td style={{ padding: 10, fontWeight: 600 }}>{bill.invoiceNumber}</td>
                  <td style={{ padding: 10 }}>{bill.patientName}</td>
                  <td style={{ padding: 10 }}>{bill.doctorName || "—"}{bill.doctorSpecialization ? <div style={{ color: "#64748b", fontSize: 12 }}>{bill.doctorSpecialization}</div> : null}</td>
                  <td style={{ padding: 10 }}>{bill.billDate}</td>
                  <td style={{ padding: 10 }}>
                    {(bill.items || []).map((item, index) => (
                      <div key={`${bill.id}-${index}`} style={{ display: "flex", justifyContent: "space-between", gap: 16, marginBottom: 4 }}>
                        <span>{item.description}</span><span>{formatMoney(item.amount)}</span>
                      </div>
                    ))}
                    <div style={{ color: "#64748b", fontSize: 12, marginTop: 6 }}>
                      Subtotal {formatMoney(bill.subtotal)}
                      {bill.gstApplicable ? ` · GST ${bill.gstRate}% ${formatMoney(bill.gstAmount)}` : ""}
                    </div>
                  </td>
                  <td style={{ padding: 10, fontWeight: 700 }}>{formatMoney(bill.totalAmount)}</td>
                  <td style={{ padding: 10 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {canEditBills && <button style={btnWarning} onClick={() => openManualBillEdit(bill)}>Edit</button>}
                      <button style={btnInfo} onClick={() => printInvoice(bill)}>Print bill</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 style={{ margin: "0 0 14px", color: "#1e293b", fontSize: 18 }}>Appointment bills</h2>
        <div style={{ marginBottom: 16 }}>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search patient or doctor..."
            style={{ ...inputStyle, width: "100%", maxWidth: 360 }}
          />
        </div>
        <Table
          columns={["Appt ID", "Patient", "Doctor", "Date", "Session / Visit Type", "Fees", "Appointment Status", "Bill Status", "Action"]}
          rows={filteredAppointments.map((appointment) => [
            appointment.appointmentId,
            appointment.patientName || "—",
            appointment.doctorName || "—",
            appointment.appointmentDate || "—",
            getAppointmentVisitDetails(appointment),
            appointment.fees ? formatMoney(appointment.fees) : "—",
            <StatusBadge status={appointment.status} />,
            billBadge(appointment),
            <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
              {appointment.status !== "Completed" && appointment.status !== "Cancelled" && (
                <button style={btnSuccess} onClick={() => markPaid(appointment)}>Mark Paid</button>
              )}
              {canEditBills && <button
                style={btnWarning}
                onClick={() => openAppointmentBillEdit(appointment)}
              >
                Edit Bill
              </button>}
              <button
                style={btnInfo}
                onClick={() => printAppointmentBill(appointment)}
              >
                Print Bill
              </button>
            </div>,
          ])}
        />
      </Card>

      <Modal
        open={showManualBilling}
        onClose={closeManualBilling}
        title={editingManualBillId ? "Edit Manual Bill" : "Create Manual Bill"}
        width="820px"
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "0 16px" }}>
          <Field label="Patient" required>
            <div style={{ position: "relative" }}>
              <input
                value={patientQuery}
                onChange={(event) => searchManualPatient(event.target.value)}
                onFocus={() => { if (!manualDraft.patientId && patientQuery.trim().length >= 2) setShowPatientSuggestions(true); }}
                onBlur={() => setTimeout(() => setShowPatientSuggestions(false), 120)}
                placeholder="Type at least 2 characters to search patients"
                style={inputStyle}
                autoComplete="off"
              />
              {showPatientSuggestions && patientQuery.trim().length >= 2 && (
                <div style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  right: 0,
                  zIndex: 30,
                  maxHeight: 220,
                  overflowY: "auto",
                  background: "#fff",
                  border: "1px solid #cbd5e1",
                  borderRadius: 8,
                  boxShadow: "0 8px 24px rgba(15,23,42,0.12)",
                }}>
                  {patientSuggestions.length ? patientSuggestions.map((patient) => (
                    <button
                      type="button"
                      key={patient.custId}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        selectManualPatient(patient);
                      }}
                      style={{
                        display: "block",
                        width: "100%",
                        padding: "10px 12px",
                        border: 0,
                        borderBottom: "1px solid #f1f5f9",
                        background: "#fff",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <strong>{patient.custName}</strong>
                      <span style={{ display: "block", color: "#64748b", fontSize: 12 }}>
                        {patient.custContact || "No contact number"} · Patient ID: {patient.custId}
                      </span>
                    </button>
                  )) : (
                    <div style={{ padding: 12, color: "#64748b", fontSize: 13 }}>No matching patients found.</div>
                  )}
                </div>
              )}
            </div>
          </Field>
          <Field label="Doctor" required>
            <select
              value={manualDraft.doctorId}
              onChange={(event) => setManualDraft((current) => ({ ...current, doctorId: event.target.value }))}
              style={inputStyle}
            >
              <option value="">-- Select doctor --</option>
              {doctors.map((doctor) => (
                <option key={doctor.userId} value={doctor.userId}>
                  {doctor.userName}{doctor.specialization ? ` — ${doctor.specialization}` : ""}
                </option>
              ))}
            </select>
            {doctors.length === 0 && (
              <div style={{ marginTop: 6, color: "#64748b", fontSize: 12 }}>No active doctors are available.</div>
            )}
          </Field>
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <strong style={{ color: "#334155", fontSize: 14 }}>Treatment summary and charges</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {suggestedTreatments.map((suggestion) => (
                <button
                  type="button"
                  key={suggestion.description}
                  onClick={() => addSuggestedTreatment(suggestion)}
                  style={{ ...btnInfo, fontSize: 12 }}
                >
                  + {suggestion.description} ({formatMoney(suggestion.amount)})
                </button>
              ))}
            </div>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 500, borderCollapse: "collapse" }}>
              <thead><tr style={{ background: "#f8fafc" }}>
                {["Treatment summary", "Charge (₹)", "Action"].map((heading) => (
                  <th key={heading} style={{ padding: 8, textAlign: "left", borderBottom: "1px solid #e2e8f0", color: "#475569", fontSize: 12 }}>{heading}</th>
                ))}
              </tr></thead>
              <tbody>
                {manualDraft.items.map((item) => (
                  <tr key={item.key}>
                    <td style={{ padding: 6 }}>
                      <input
                        value={item.description}
                        onChange={(event) => updateLine(item.key, "description", event.target.value)}
                        placeholder="e.g. Tooth Cleaning"
                        style={inputStyle}
                      />
                    </td>
                    <td style={{ padding: 6 }}>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={item.amount}
                        onChange={(event) => updateLine(item.key, "amount", event.target.value)}
                        placeholder="0.00"
                        style={inputStyle}
                      />
                    </td>
                    <td style={{ padding: 6 }}>
                      <button
                        type="button"
                        disabled={manualDraft.items.length === 1}
                        onClick={() => setManualDraft((current) => ({
                          ...current,
                          items: current.items.filter((line) => line.key !== item.key),
                        }))}
                        style={{ ...btnDanger, minHeight: 36 }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            onClick={() => setManualDraft((current) => ({ ...current, items: [...current.items, createEmptyLine()] }))}
            style={{ ...btnInfo, marginTop: 8 }}
          >
            + Add treatment charge
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, padding: 12, background: "#f8fafc", borderRadius: 10, marginBottom: 14 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, color: "#334155", fontWeight: 600, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={manualDraft.gstApplicable}
              onChange={(event) => setManualDraft((current) => ({ ...current, gstApplicable: event.target.checked }))}
            />
            GST applies to this bill
          </label>
          {manualDraft.gstApplicable && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <label htmlFor="manual-bill-gst-rate" style={{ fontSize: 13, color: "#475569" }}>GST rate</label>
              <input
                id="manual-bill-gst-rate"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={manualDraft.gstRate}
                onChange={(event) => setManualDraft((current) => ({ ...current, gstRate: event.target.value }))}
                style={{ ...inputStyle, width: 110 }}
              />
              <span>%</span>
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 18px", marginLeft: "auto", fontSize: 13, color: "#475569" }}>
            <span>Subtotal: <strong>{formatMoney(draftSubtotal)}</strong></span>
            {manualDraft.gstApplicable && <span>GST: <strong>{formatMoney(draftGstAmount)}</strong></span>}
            <span style={{ color: "#0f172a", fontSize: 15 }}>Total: <strong>{formatMoney(draftTotal)}</strong></span>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <button style={btnPrimary} disabled={savingManualBill} onClick={saveManualBill}>
            {savingManualBill ? "Saving..." : editingManualBillId ? "Save Changes" : "Save Bill"}
          </button>
          <button
            style={{ ...btnPrimary, background: "#64748b" }}
            disabled={savingManualBill}
            onClick={closeManualBilling}
          >
            Cancel
          </button>
        </div>
      </Modal>

      <Modal
        open={Boolean(editingAppointmentBill)}
        onClose={() => setEditingAppointmentBill(null)}
        title="Edit Appointment Bill"
        width="560px"
      >
        {editingAppointmentBill && (
          <>
            <div style={{ padding: 12, marginBottom: 14, borderRadius: 8, background: "#f8fafc", color: "#475569", fontSize: 13 }}>
              Patient: <strong>{editingAppointmentBill.patientName || "—"}</strong>
              <span style={{ margin: "0 8px" }}>·</span>
              Doctor: <strong>{editingAppointmentBill.doctorName || "—"}</strong>
            </div>
            <Field label="Treatment summary" required>
              <input
                value={appointmentBillDraft.summary}
                onChange={(event) => setAppointmentBillDraft((current) => ({ ...current, summary: event.target.value }))}
                style={inputStyle}
              />
            </Field>
            <Field label="Charge amount (₹)" required>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={appointmentBillDraft.fees}
                onChange={(event) => setAppointmentBillDraft((current) => ({ ...current, fees: event.target.value }))}
                disabled={Boolean(editingAppointmentBill.treatmentPackageId && editingAppointmentBill.paymentStatus === "Paid")}
                style={inputStyle}
              />
              {editingAppointmentBill.treatmentPackageId && editingAppointmentBill.paymentStatus === "Paid" && (
                <div style={{ marginTop: 6, color: "#64748b", fontSize: 12 }}>
                  The charge cannot be changed after it has been deducted from a treatment package.
                </div>
              )}
            </Field>
            <div style={{ margin: "0 0 16px", padding: 12, borderRadius: 8, background: "#f8fafc", textAlign: "right" }}>
              Total: <strong>{formatMoney(appointmentBillDraft.fees)}</strong>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button style={btnPrimary} onClick={saveAppointmentBill}>Save Changes</button>
              <button
                style={{ ...btnPrimary, background: "#64748b" }}
                onClick={() => setEditingAppointmentBill(null)}
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
