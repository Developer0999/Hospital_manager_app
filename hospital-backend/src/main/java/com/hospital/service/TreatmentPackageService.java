package com.hospital.service;

import com.hospital.entity.Customer;
import com.hospital.entity.TreatmentPackage;
import com.hospital.entity.TreatmentPackageTransaction;
import com.hospital.repository.AppointmentRepository;
import com.hospital.repository.CustomerRepository;
import com.hospital.repository.TreatmentPackageRepository;
import com.hospital.repository.TreatmentPackageTransactionRepository;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class TreatmentPackageService {
    private final TreatmentPackageRepository packageRepository;
    private final TreatmentPackageTransactionRepository transactionRepository;
    private final CustomerRepository customerRepository;
    private final AppointmentRepository appointmentRepository;

    public TreatmentPackageService(
            TreatmentPackageRepository packageRepository,
            TreatmentPackageTransactionRepository transactionRepository,
            CustomerRepository customerRepository,
            AppointmentRepository appointmentRepository) {
        this.packageRepository = packageRepository;
        this.transactionRepository = transactionRepository;
        this.customerRepository = customerRepository;
        this.appointmentRepository = appointmentRepository;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listByHospital(Long hospitalId) {
        return packageRepository.findByHospitalIdOrderByCreatedAtDesc(hospitalId)
                .stream().map(this::toView).toList();
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listActiveByPatient(Long hospitalId, Long customerId) {
        return packageRepository.findByHospitalIdAndCustomerIdAndStatusOrderByCreatedAtDesc(
                        hospitalId, customerId, "ACTIVE")
                .stream().map(this::toView).toList();
    }

    @Transactional
    public Map<String, Object> create(TreatmentPackage treatmentPackage) {
        if (treatmentPackage.getHospitalId() == null || treatmentPackage.getCustomerId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Hospital and patient are required.");
        }
        if (treatmentPackage.getPackagePrice() == null
                || treatmentPackage.getPackagePrice().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Package price must be greater than zero.");
        }
        if (treatmentPackage.getTreatmentName() == null || treatmentPackage.getTreatmentName().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Treatment name is required.");
        }

        Customer patient = customerRepository.findById(treatmentPackage.getCustomerId())
                .filter(customer -> Objects.equals(customer.getHospitalId(), treatmentPackage.getHospitalId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient not found."));
        treatmentPackage.setPatientName(patient.getCustName());
        treatmentPackage.setStatus("ACTIVE");
        return toView(packageRepository.save(treatmentPackage));
    }

    @Transactional
    public Map<String, Object> update(Long packageId, TreatmentPackage update) {
        TreatmentPackage existing = getPackage(packageId);
        if (update.getTreatmentName() == null || update.getTreatmentName().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Treatment name is required.");
        }
        if (update.getPackagePrice() == null
                || update.getPackagePrice().compareTo(BigDecimal.ZERO) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Package price must be greater than zero.");
        }
        existing.setTreatmentName(update.getTreatmentName().trim());
        existing.setPackagePrice(update.getPackagePrice());
        existing.setDetails(update.getDetails());
        if (update.getStatus() != null) {
            String status = update.getStatus().trim().toUpperCase();
            if (!"ACTIVE".equals(status) && !"INACTIVE".equals(status)) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Package status must be ACTIVE or INACTIVE.");
            }
            existing.setStatus(status);
        }
        return toView(packageRepository.save(existing));
    }

    @Transactional
    public void delete(Long packageId) {
        getPackage(packageId);
        if (transactionRepository.existsByTreatmentPackageId(packageId)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Packages with payment or visit history cannot be deleted.");
        }
        if (appointmentRepository.existsByTreatmentPackageId(packageId)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "This package is linked to an appointment and cannot be deleted.");
        }
        packageRepository.deleteById(packageId);
    }

    @Transactional
    public Map<String, Object> recordPayment(Long packageId, BigDecimal amount, String recordedBy, String note) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Payment must be greater than zero.");
        }
        TreatmentPackage treatmentPackage = getPackage(packageId);

        TreatmentPackageTransaction transaction = new TreatmentPackageTransaction();
        transaction.setTreatmentPackageId(packageId);
        transaction.setTransactionType("PAYMENT");
        transaction.setAmount(amount);
        transaction.setRecordedBy(recordedBy);
        transaction.setNote(note);
        transaction = transactionRepository.save(transaction);
        return transactionView(transaction);
    }

    @Transactional
    public Map<String, Object> complete(Long packageId) {
        TreatmentPackage treatmentPackage = getPackage(packageId);
        treatmentPackage.setStatus("COMPLETED");
        return toView(packageRepository.save(treatmentPackage));
    }

    @Transactional(readOnly = true)
    public void validateAppointmentPackage(Long packageId, Long hospitalId, Long customerId) {
        TreatmentPackage treatmentPackage = getPackage(packageId);
        if (!Objects.equals(treatmentPackage.getHospitalId(), hospitalId)
                || !Objects.equals(treatmentPackage.getCustomerId(), customerId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected package does not match the appointment patient.");
        }
        if (!"ACTIVE".equals(treatmentPackage.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This treatment package is completed.");
        }
    }

    @Transactional
    public void recordVisitCharge(Long packageId, Long appointmentId, Long hospitalId,
                                  Long customerId, BigDecimal amount, String recordedBy) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Visit charge must be greater than zero.");
        }
        TreatmentPackage treatmentPackage = getPackage(packageId);
        if (!Objects.equals(treatmentPackage.getHospitalId(), hospitalId)
                || !Objects.equals(treatmentPackage.getCustomerId(), customerId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected package does not match the appointment patient.");
        }
        if (!"ACTIVE".equals(treatmentPackage.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This treatment package is completed.");
        }
        if (transactionRepository.existsByAppointmentIdAndTransactionType(appointmentId, "CHARGE")) {
            return;
        }

        TreatmentPackageTransaction transaction = new TreatmentPackageTransaction();
        transaction.setTreatmentPackageId(packageId);
        transaction.setTransactionType("CHARGE");
        transaction.setAmount(amount);
        transaction.setAppointmentId(appointmentId);
        transaction.setRecordedBy(recordedBy);
        transaction.setNote("Consultation fee paid from treatment package");
        transactionRepository.save(transaction);
    }

    private TreatmentPackage getPackage(Long id) {
        return packageRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Treatment package not found."));
    }

    private Map<String, Object> toView(TreatmentPackage treatmentPackage) {
        List<TreatmentPackageTransaction> transactions =
                transactionRepository.findByTreatmentPackageIdOrderByCreatedAtDesc(treatmentPackage.getId());
        BigDecimal payments = transactions.stream()
                .filter(item -> "PAYMENT".equals(item.getTransactionType()))
                .map(TreatmentPackageTransaction::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal charges = transactions.stream()
                .filter(item -> "CHARGE".equals(item.getTransactionType()))
                .map(TreatmentPackageTransaction::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal collected = payments.add(charges);

        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", treatmentPackage.getId());
        view.put("hospitalId", treatmentPackage.getHospitalId());
        view.put("customerId", treatmentPackage.getCustomerId());
        view.put("patientName", treatmentPackage.getPatientName());
        view.put("doctorId", treatmentPackage.getDoctorId());
        view.put("doctorName", treatmentPackage.getDoctorName());
        view.put("treatmentName", treatmentPackage.getTreatmentName());
        view.put("packagePrice", treatmentPackage.getPackagePrice());
        view.put("details", treatmentPackage.getDetails());
        view.put("status", treatmentPackage.getStatus());
        view.put("createdAt", treatmentPackage.getCreatedAt());
        view.put("collectedAmount", collected);
        view.put("paymentAmount", payments);
        view.put("chargesAmount", charges);
        view.put("pendingAmount", treatmentPackage.getPackagePrice().subtract(collected).max(BigDecimal.ZERO));
        view.put("availableBalance", payments.subtract(charges));
        view.put("hasTransactions", !transactions.isEmpty());
        view.put("hasAppointments", appointmentRepository.existsByTreatmentPackageId(treatmentPackage.getId()));
        view.put("transactions", transactions.stream().map(this::transactionView).toList());
        return view;
    }

    private Map<String, Object> transactionView(TreatmentPackageTransaction transaction) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", transaction.getId());
        view.put("treatmentPackageId", transaction.getTreatmentPackageId());
        view.put("transactionType", transaction.getTransactionType());
        view.put("amount", transaction.getAmount());
        view.put("appointmentId", transaction.getAppointmentId());
        view.put("recordedBy", transaction.getRecordedBy());
        view.put("note", transaction.getNote());
        view.put("createdAt", transaction.getCreatedAt());
        return view;
    }
}
