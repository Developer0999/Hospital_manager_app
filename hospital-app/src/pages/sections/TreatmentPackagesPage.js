import React, { useEffect, useMemo, useState } from "react";
import { getCustomersByHospital, TreatmentPackageAPI } from "../../api";
import {
  PageTitle, Card, Field, Modal, StatusBadge,
  inputStyle, btnPrimary, btnSuccess, btnInfo, btnWarning, btnDanger, statsGrid,
} from "../../components/UI";

const emptyForm = (hospitalId) => ({
  hospitalId,
  customerId: "",
  doctorId: "",
  doctorName: "",
  treatmentName: "",
  packagePrice: "",
  details: "",
  status: "ACTIVE",
});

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

export default function TreatmentPackagesPage({ session }) {
  const isDoctor = session.role === "DOCTOR";
  const isReceptionist = session.role === "RECEPTIONIST";
  const canManagePackages = isDoctor || session.role === "HOSPITAL_ADMIN";
  const [packages, setPackages] = useState([]);
  const [patients, setPatients] = useState([]);
  const [form, setForm] = useState(emptyForm(session.hospitalId));
  const [showCreate, setShowCreate] = useState(false);
  const [editingPackageId, setEditingPackageId] = useState(null);
  const [selectedPackage, setSelectedPackage] = useState(null);
  const [paymentPackage, setPaymentPackage] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [saving, setSaving] = useState(false);

  const loadPackages = async () => {
    try {
      const response = await TreatmentPackageAPI.byHospital(session.hospitalId);
      setPackages(response.data);
      setSelectedPackage((current) => current
        ? response.data.find((item) => item.id === current.id) || null
        : null);
    } catch (error) {
      alert(`Could not load treatment packages: ${error.message}`);
    }
  };

  const openEdit = (treatmentPackage) => {
    setForm({
      hospitalId: session.hospitalId,
      customerId: treatmentPackage.customerId,
      doctorId: treatmentPackage.doctorId || "",
      doctorName: treatmentPackage.doctorName || "",
      treatmentName: treatmentPackage.treatmentName || "",
      packagePrice: String(treatmentPackage.packagePrice ?? ""),
      details: treatmentPackage.details || "",
      status: treatmentPackage.status || "ACTIVE",
    });
    setEditingPackageId(treatmentPackage.id);
    setShowCreate(true);
  };

  const savePackage = async () => {
    if (!form.treatmentName.trim() || !(Number(form.packagePrice) > 0)) {
      alert("Enter a treatment name and package price greater than zero.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        treatmentName: form.treatmentName.trim(),
        packagePrice: Number(form.packagePrice),
        details: form.details,
        status: form.status,
      };
      if (editingPackageId) {
        await TreatmentPackageAPI.update(editingPackageId, payload);
      } else {
        await TreatmentPackageAPI.create({
          ...form,
          customerId: Number(form.customerId),
          packagePrice: Number(form.packagePrice),
        });
      }
      setShowCreate(false);
      setEditingPackageId(null);
      await loadPackages();
    } catch (error) {
      alert(`Could not ${editingPackageId ? "update" : "create"} treatment package: ${error.response?.data?.message || error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const deletePackage = async (treatmentPackage) => {
    if (treatmentPackage.hasTransactions || treatmentPackage.hasAppointments) {
      alert("This package has payment history, visit deductions, or linked appointments and cannot be deleted.");
      return;
    }
    if (!window.confirm(`Delete the ${treatmentPackage.treatmentName} package for ${treatmentPackage.patientName}? This cannot be undone.`)) {
      return;
    }
    try {
      await TreatmentPackageAPI.delete(treatmentPackage.id);
      await loadPackages();
    } catch (error) {
      alert(`Could not delete treatment package: ${error.response?.data?.message || error.message}`);
    }
  };

  useEffect(() => {
    loadPackages();
    getCustomersByHospital(session.hospitalId)
      .then((response) => setPatients(response.data))
      .catch((error) => alert(`Could not load patients: ${error.message}`));
  }, [session.hospitalId]);

  const filteredPackages = useMemo(() => packages.filter((treatmentPackage) =>
    `${treatmentPackage.patientName || ""} ${treatmentPackage.treatmentName || ""} ${treatmentPackage.doctorName || ""}`
      .toLowerCase().includes(search.trim().toLowerCase()) &&
    (statusFilter === "All" || treatmentPackage.status === statusFilter) &&
    (!startDate || !treatmentPackage.createdAt || String(treatmentPackage.createdAt).slice(0, 10) >= startDate) &&
    (!endDate || !treatmentPackage.createdAt || String(treatmentPackage.createdAt).slice(0, 10) <= endDate)
  ), [packages, search, startDate, endDate, statusFilter]);

  const openCreate = () => {
    setForm({
      ...emptyForm(session.hospitalId),
      doctorId: session.userId || session.id || "",
      doctorName: session.userName || session.ownerName || "",
    });
    setEditingPackageId(null);
    setShowCreate(true);
  };

  const recordPayment = async () => {
    if (!(Number(paymentAmount) > 0)) {
      alert("Enter a payment amount greater than zero.");
      return;
    }
    setSaving(true);
    try {
      await TreatmentPackageAPI.recordPayment(paymentPackage.id, {
        amount: Number(paymentAmount),
        recordedBy: session.userName || session.ownerName || session.userId || "Reception",
        note: paymentNote,
      });
      setPaymentPackage(null);
      setPaymentAmount("");
      setPaymentNote("");
      await loadPackages();
    } catch (error) {
      alert(`Could not record payment: ${error.response?.data?.message || error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const completePackage = async (treatmentPackage) => {
    if (!window.confirm(`Mark ${treatmentPackage.treatmentName} for ${treatmentPackage.patientName} as completed? New visit charges will no longer be allowed.`)) {
      return;
    }
    try {
      await TreatmentPackageAPI.complete(treatmentPackage.id);
      if (selectedPackage?.id === treatmentPackage.id) setSelectedPackage(null);
      await loadPackages();
    } catch (error) {
      alert(`Could not complete package: ${error.response?.data?.message || error.message}`);
    }
  };

  const printReceipt = (treatmentPackage, transaction) => {
    const receiptWindow = window.open("", "_blank", "width=720,height=800");
    if (!receiptWindow) {
      alert("Allow pop-ups to print a receipt.");
      return;
    }
    const date = transaction.createdAt ? new Date(transaction.createdAt).toLocaleString() : "—";
    receiptWindow.document.write(`<!doctype html><html><head><title>Payment Receipt</title>
      <style>body{font-family:Arial,sans-serif;max-width:680px;margin:32px auto;color:#172033}
      h1{text-align:center}hr{border:0;border-top:1px solid #cbd5e1}
      .line{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #e2e8f0}
      .amount{text-align:right;font-size:22px;font-weight:bold;margin-top:24px}</style>
      </head><body><h1>Payment Receipt</h1><p style="text-align:center">Hospital Appointment System</p><hr/>
      <div class="line"><b>Receipt</b><span>#${escapeHtml(transaction.id)}</span></div>
      <div class="line"><b>Patient</b><span>${escapeHtml(treatmentPackage.patientName)}</span></div>
      <div class="line"><b>Treatment package</b><span>${escapeHtml(treatmentPackage.treatmentName)}</span></div>
      <div class="line"><b>Received on</b><span>${escapeHtml(date)}</span></div>
      <div class="line"><b>Received by</b><span>${escapeHtml(transaction.recordedBy || "—")}</span></div>
      <div class="line"><b>Note</b><span>${escapeHtml(transaction.note || "—")}</span></div>
      <p class="amount">Amount received: ${escapeHtml(formatMoney(transaction.amount))}</p>
      <script>window.onload=()=>window.print();</script></body></html>`);
    receiptWindow.document.close();
  };

  const totals = [
    { label: "Active Packages", value: packages.filter((item) => item.status === "ACTIVE").length, color: "#2563eb" },
    { label: "Collected", value: formatMoney(packages.reduce((sum, item) => sum + Number(item.collectedAmount || 0), 0)), color: "#059669" },
    { label: "Visit Deductions", value: formatMoney(packages.reduce((sum, item) => sum + Number(item.chargesAmount || 0), 0)), color: "#7c3aed" },
    { label: "Pending Amount", value: formatMoney(packages.reduce((sum, item) => sum + Number(item.pendingAmount || 0), 0)), color: "#d97706" },
  ];

  const clearFilters = () => {
    setSearch("");
    setStartDate("");
    setEndDate("");
    setStatusFilter("All");
  };

  const renderActions = (treatmentPackage) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      <button style={btnInfo} onClick={() => setSelectedPackage(treatmentPackage)}>Details / History</button>
      {canManagePackages && treatmentPackage.status !== "COMPLETED" && (
        <button style={btnWarning} onClick={() => openEdit(treatmentPackage)}>Edit</button>
      )}
      {canManagePackages && (
        <button
          style={{ ...btnDanger, opacity: treatmentPackage.hasTransactions || treatmentPackage.hasAppointments ? 0.55 : 1 }}
          disabled={treatmentPackage.hasTransactions || treatmentPackage.hasAppointments}
          title={treatmentPackage.hasTransactions || treatmentPackage.hasAppointments
            ? "Packages with transactions or linked appointments cannot be deleted."
            : "Delete package"}
          onClick={() => deletePackage(treatmentPackage)}
        >
          Delete
        </button>
      )}
      {isReceptionist && (
        <button style={btnSuccess} onClick={() => setPaymentPackage(treatmentPackage)}>Record Payment</button>
      )}
      {isDoctor && treatmentPackage.status === "ACTIVE" && (
        <button style={{ ...btnPrimary, background: "#64748b" }} onClick={() => completePackage(treatmentPackage)}>Complete Package</button>
      )}
    </div>
  );

  return (
    <div>
      <style>{`
        .treatment-package-table { display: block; }
        .treatment-package-cards { display: none; }
        @media (max-width: 900px) {
          .treatment-package-table { display: none; }
          .treatment-package-cards { display: grid; gap: 12px; }
        }
      `}</style>
      <PageTitle
        icon="🦷"
        title="Treatment Packages"
        subtitle="Manage long-term treatment packages, collections, visit deductions, and pending amounts"
      />

      <div style={statsGrid}>
        {totals.map((card) => (
          <Card key={card.label} style={{ textAlign: "center", borderTop: `4px solid ${card.color}` }}>
            <div style={{ fontSize: 22, fontWeight: 700, color: "#0f172a" }}>{card.value}</div>
            <div style={{ marginTop: 6, color: "#64748b", fontSize: 13 }}>{card.label}</div>
          </Card>
        ))}
      </div>

      <Card>
        <div style={{ display: "flex", gap: 12, justifyContent: "space-between", flexWrap: "wrap", marginBottom: 16 }}>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search patient, treatment, or doctor..."
            style={{ ...inputStyle, flex: "1 1 260px", maxWidth: 420 }}
          />
          {isDoctor && <button style={btnPrimary} onClick={openCreate}>+ Create Patient Package</button>}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <label style={{ fontSize: 13, color: "#475569" }}>Created</label>
          <input aria-label="Created from" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} style={{ ...inputStyle, width: 170 }} />
          <span style={{ color: "#64748b" }}>to</span>
          <input aria-label="Created to" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} style={{ ...inputStyle, width: 170 }} />
          <button style={{ ...btnInfo, padding: "8px 14px" }} onClick={clearFilters}>Clear filters</button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {["All", "ACTIVE", "INACTIVE", "COMPLETED"].map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                style={{
                  padding: "6px 14px",
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  border: active ? "2px solid #1d4ed8" : "1px solid #cbd5e1",
                  background: active ? "#1d4ed8" : "#f8fafc",
                  color: active ? "#fff" : "#475569",
                }}
              >
                {status === "All" ? status : status[0] + status.slice(1).toLowerCase()}
              </button>
            );
          })}
        </div>
        <div className="treatment-package-table" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050 }}>
            <thead>
              <tr style={{ background: "#f8fafc" }}>
                {["Patient", "Treatment", "Doctor", "Package Price", "Collected", "Visit Deductions", "Pending Amount", "Status", "Actions"].map((heading) => (
                  <th key={heading} style={{ padding: 10, textAlign: "left", borderBottom: "2px solid #e2e8f0", fontSize: 12, color: "#475569" }}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredPackages.length === 0 ? (
                <tr><td colSpan={9} style={{ padding: 32, textAlign: "center", color: "#64748b" }}>No treatment packages found.</td></tr>
              ) : filteredPackages.map((treatmentPackage) => (
                <tr key={treatmentPackage.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                  <td style={{ padding: 10 }}>{treatmentPackage.patientName}</td>
                  <td style={{ padding: 10 }}>{treatmentPackage.treatmentName}</td>
                  <td style={{ padding: 10 }}>{treatmentPackage.doctorName || "—"}</td>
                  <td style={{ padding: 10 }}>{formatMoney(treatmentPackage.packagePrice)}</td>
                  <td style={{ padding: 10 }}>{formatMoney(treatmentPackage.collectedAmount)}</td>
                  <td style={{ padding: 10 }}>{formatMoney(treatmentPackage.chargesAmount)}</td>
                  <td style={{ padding: 10 }}>{formatMoney(treatmentPackage.pendingAmount)}</td>
                  <td style={{ padding: 10 }}><StatusBadge status={treatmentPackage.status} /></td>
                  <td style={{ padding: 10 }}>{renderActions(treatmentPackage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="treatment-package-cards">
          {filteredPackages.length === 0 ? (
            <div style={{ padding: 24, textAlign: "center", color: "#64748b" }}>No treatment packages found.</div>
          ) : filteredPackages.map((treatmentPackage) => (
            <div key={treatmentPackage.id} style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", marginBottom: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{treatmentPackage.treatmentName}</div>
                  <div style={{ color: "#64748b", fontSize: 13, marginTop: 3 }}>{treatmentPackage.patientName}</div>
                </div>
                <StatusBadge status={treatmentPackage.status} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, fontSize: 13, marginBottom: 12 }}>
                <div><span style={{ color: "#64748b" }}>Doctor</span><br />{treatmentPackage.doctorName || "—"}</div>
                <div><span style={{ color: "#64748b" }}>Package price</span><br />{formatMoney(treatmentPackage.packagePrice)}</div>
                <div><span style={{ color: "#64748b" }}>Collected</span><br />{formatMoney(treatmentPackage.collectedAmount)}</div>
                <div><span style={{ color: "#64748b" }}>Visit deductions</span><br />{formatMoney(treatmentPackage.chargesAmount)}</div>
                <div><span style={{ color: "#64748b" }}>Pending amount</span><br />{formatMoney(treatmentPackage.pendingAmount)}</div>
              </div>
              {renderActions(treatmentPackage)}
            </div>
          ))}
        </div>
      </Card>

      <Modal open={showCreate} onClose={() => { setShowCreate(false); setEditingPackageId(null); }} title={editingPackageId ? "Edit Treatment Package" : "Create Treatment Package"} width="620px">
        {!editingPackageId && (
          <Field label="Patient" required>
            <select name="customerId" value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })} style={inputStyle}>
              <option value="">-- Select patient --</option>
              {patients.map((patient) => <option key={patient.custId} value={patient.custId}>{patient.custName} — {patient.custContact}</option>)}
            </select>
          </Field>
        )}
        <Field label="Treatment name" required>
          <input value={form.treatmentName} onChange={(event) => setForm({ ...form, treatmentName: event.target.value })} placeholder="e.g. Root Canal" style={inputStyle} />
        </Field>
        <Field label="Agreed package price (₹)" required>
          <input type="number" min="0.01" step="0.01" value={form.packagePrice} onChange={(event) => setForm({ ...form, packagePrice: event.target.value })} style={inputStyle} />
        </Field>
        {editingPackageId && (
          <Field label="Package status" required>
            <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} style={inputStyle}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </Field>
        )}
        <Field label="Treatment details / included work">
          <textarea rows={4} value={form.details} onChange={(event) => setForm({ ...form, details: event.target.value })} style={{ ...inputStyle, resize: "vertical" }} />
        </Field>
        <div style={{ display: "flex", gap: 10 }}>
          <button style={btnPrimary} disabled={saving} onClick={savePackage}>{saving ? "Saving..." : editingPackageId ? "Save Changes" : "Create Package"}</button>
          <button style={{ ...btnPrimary, background: "#64748b" }} onClick={() => { setShowCreate(false); setEditingPackageId(null); }}>Cancel</button>
        </div>
      </Modal>

      <Modal open={Boolean(paymentPackage)} onClose={() => setPaymentPackage(null)} title="Record Package Payment" width="520px">
        {paymentPackage && (
          <>
            <p style={{ marginTop: 0, color: "#475569" }}>
              {paymentPackage.patientName} — {paymentPackage.treatmentName}<br />
              Pending amount: <b>{formatMoney(paymentPackage.pendingAmount)}</b>
            </p>
            <Field label="Payment amount (₹)" required>
              <input type="number" min="0.01" step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} style={inputStyle} />
            </Field>
            <Field label="Payment note / method">
              <input value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} placeholder="Cash, UPI, card..." style={inputStyle} />
            </Field>
            <div style={{ display: "flex", gap: 10 }}>
              <button style={btnSuccess} disabled={saving} onClick={recordPayment}>{saving ? "Saving..." : "Save Payment"}</button>
              <button style={{ ...btnPrimary, background: "#64748b" }} onClick={() => setPaymentPackage(null)}>Cancel</button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={Boolean(selectedPackage)} onClose={() => setSelectedPackage(null)} title="Treatment Package Details and Ledger" width="850px">
        {selectedPackage && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 18 }}>
              {[
                ["Patient", selectedPackage.patientName],
                ["Treatment", selectedPackage.treatmentName],
                ["Package price", formatMoney(selectedPackage.packagePrice)],
                ["Collected", formatMoney(selectedPackage.collectedAmount)],
                ["Visit deductions", formatMoney(selectedPackage.chargesAmount)],
                ["Pending amount", formatMoney(selectedPackage.pendingAmount)],
                ["Status", selectedPackage.status],
              ].map(([label, value]) => (
                <div key={label} style={{ padding: 12, borderRadius: 8, background: "#f8fafc" }}>
                  <div style={{ fontSize: 11, color: "#64748b" }}>{label}</div>
                  <div style={{ marginTop: 4, fontWeight: 700 }}>{value}</div>
                </div>
              ))}
            </div>
            {selectedPackage.details && <p style={{ whiteSpace: "pre-wrap", color: "#475569" }}>{selectedPackage.details}</p>}
            <h4>Payment and visit-charge history</h4>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
                <thead><tr style={{ background: "#f8fafc" }}>
                  {["Date", "Type", "Amount", "Appointment", "Recorded By", "Note", "Receipt"].map((heading) => (
                    <th key={heading} style={{ padding: 9, textAlign: "left", borderBottom: "1px solid #e2e8f0" }}>{heading}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {(selectedPackage.transactions || []).length === 0 ? (
                    <tr><td colSpan={7} style={{ padding: 20, textAlign: "center", color: "#64748b" }}>No payments or visit charges recorded.</td></tr>
                  ) : selectedPackage.transactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td style={{ padding: 9 }}>{transaction.createdAt ? new Date(transaction.createdAt).toLocaleString() : "—"}</td>
                      <td style={{ padding: 9 }}>{transaction.transactionType === "PAYMENT" ? "Payment" : "Visit charge"}</td>
                      <td style={{ padding: 9, color: transaction.transactionType === "PAYMENT" ? "#047857" : "#b91c1c" }}>
                        {transaction.transactionType === "PAYMENT" ? "+" : "−"}{formatMoney(transaction.amount)}
                      </td>
                      <td style={{ padding: 9 }}>{transaction.appointmentId || "—"}</td>
                      <td style={{ padding: 9 }}>{transaction.recordedBy || "—"}</td>
                      <td style={{ padding: 9 }}>{transaction.note || "—"}</td>
                      <td style={{ padding: 9 }}>
                        {transaction.transactionType === "PAYMENT" && isReceptionist && (
                          <button style={btnInfo} onClick={() => printReceipt(selectedPackage, transaction)}>Print</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
