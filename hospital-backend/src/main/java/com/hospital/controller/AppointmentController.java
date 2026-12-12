package com.hospital.controller;

import com.hospital.entity.Appointment;
import com.hospital.repository.AppointmentRepository;
import com.hospital.service.TreatmentPackageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/appointments")
@CrossOrigin(origins = "*")
public class AppointmentController {

    private static final Logger logger = LoggerFactory.getLogger(AppointmentController.class);

    private final AppointmentRepository repo;
    private final TreatmentPackageService treatmentPackageService;

    public AppointmentController(AppointmentRepository repo, TreatmentPackageService treatmentPackageService) {
        this.repo = repo;
        this.treatmentPackageService = treatmentPackageService;
    }

    @GetMapping
    public List<Appointment> getAll() {
        logger.info("Fetching all appointments");
        return repo.findAll();
    }
   

    @GetMapping("/{id}")
    public ResponseEntity<Appointment> getById(@PathVariable Long id) {
        logger.info("Fetching appointment with id={}", id);
        return repo.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/hospital/{hospitalId}")
    public List<Appointment> getByHospital(@PathVariable Long hospitalId) {
        return repo.findByHospitalId(hospitalId);
    }

    @GetMapping("/doctor/{doctorId}")
    public List<Appointment> getByDoctor(@PathVariable Long doctorId) {
        return repo.findByDoctorId(doctorId);
    }

    @GetMapping("/customer/{customerId}")
    public List<Appointment> getByCustomer(@PathVariable Long customerId) {
        return repo.findByCustomerId(customerId);
    }

    @GetMapping("/hospital/{hospitalId}/date/{date}")
    public List<Appointment> getByHospitalAndDate(@PathVariable Long hospitalId,
                                                   @PathVariable String date) {
        return repo.findByHospitalIdAndAppointmentDate(hospitalId, date);
    }

    @PostMapping
    @Transactional
    public Appointment save(@RequestBody Appointment a) {
        logger.info("Creating appointment for customerId={} hospitalId={}", a.getCustomerId(), a.getHospitalId());
        normalizePaymentStatus(a);
        if (a.getTreatmentPackageId() != null && !"Completed".equals(a.getStatus())) {
            treatmentPackageService.validateAppointmentPackage(
                    a.getTreatmentPackageId(), a.getHospitalId(), a.getCustomerId());
        }
        if (a.getTreatmentPackageId() != null && "Completed".equals(a.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Book the appointment first, then complete the visit.");
        }
        if (a.getStatus() == null || a.getStatus().isBlank()) {
            a.setStatus("Pending");
        }
        Appointment saved = repo.save(a);
        if ("Paid".equals(saved.getPaymentStatus()) && saved.getTreatmentPackageId() != null) {
            recordPackageConsultationFee(saved, saved.getAppointmentId());
        }
        return saved;
    }

    @PutMapping("/{id}")
    @Transactional
    public Appointment update(@PathVariable Long id, @RequestBody Appointment a) {
        logger.info("Updating appointment id={}", id);
        normalizePaymentStatus(a);
        Appointment existing = repo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Appointment not found."));
        boolean alreadyPaid = "Paid".equals(existing.getPaymentStatus());
        boolean shouldEnsurePackageCharge = "Paid".equals(a.getPaymentStatus())
                && a.getTreatmentPackageId() != null;

        if ("Completed".equals(existing.getStatus())
                && !java.util.Objects.equals(existing.getTreatmentPackageId(), a.getTreatmentPackageId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Completed appointment packages cannot be changed.");
        }

        if (alreadyPaid && existing.getTreatmentPackageId() != null
                && (!java.util.Objects.equals(existing.getTreatmentPackageId(), a.getTreatmentPackageId())
                || !java.util.Objects.equals(existing.getCustomerId(), a.getCustomerId())
                || !java.util.Objects.equals(existing.getHospitalId(), a.getHospitalId())
                || !sameFee(existing.getFees(), a.getFees())
                || "Pending".equals(a.getPaymentStatus()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Paid package appointments cannot change package, patient, hospital, consultation fee, or payment status.");
        }

        boolean assigningDifferentPackage = a.getTreatmentPackageId() != null
                && !java.util.Objects.equals(existing.getTreatmentPackageId(), a.getTreatmentPackageId());
        if (assigningDifferentPackage) {
            treatmentPackageService.validateAppointmentPackage(
                    a.getTreatmentPackageId(), a.getHospitalId(), a.getCustomerId());
        }
        if (shouldEnsurePackageCharge) {
            recordPackageConsultationFee(a, id);
        }
        a.setAppointmentId(id);
        return repo.save(a);
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<Appointment> updateStatus(@PathVariable Long id,
                                                    @RequestParam String status) {
        logger.info("Updating appointment status id={} to {}", id, status);
        return repo.findById(id)
                .map(appointment -> {
                    appointment.setStatus(status);
                    return ResponseEntity.ok(repo.save(appointment));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    private void normalizePaymentStatus(Appointment appointment) {
        String paymentStatus = appointment.getPaymentStatus();
        if (paymentStatus == null || paymentStatus.isBlank()) {
            appointment.setPaymentStatus("Pending");
        } else if ("Paid".equalsIgnoreCase(paymentStatus.trim())) {
            appointment.setPaymentStatus("Paid");
        } else if ("Pending".equalsIgnoreCase(paymentStatus.trim())) {
            appointment.setPaymentStatus("Pending");
        } else {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Payment status must be Paid or Pending.");
        }
    }

    private void recordPackageConsultationFee(Appointment appointment, Long appointmentId) {
        Double consultationFee = appointment.getFees();
        if (consultationFee == null || !Double.isFinite(consultationFee) || consultationFee <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Enter a consultation fee before marking this package appointment Paid.");
        }
        treatmentPackageService.recordVisitCharge(
                appointment.getTreatmentPackageId(), appointmentId, appointment.getHospitalId(),
                appointment.getCustomerId(), BigDecimal.valueOf(consultationFee), appointment.getRecordedBy());
    }

    private boolean sameFee(Double existingFee, Double requestedFee) {
        if (existingFee == null || requestedFee == null) {
            return existingFee == requestedFee;
        }
        return Double.compare(existingFee, requestedFee) == 0;
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        logger.info("Deleting appointment id={}", id);
        repo.deleteById(id);
        return ResponseEntity.ok().build();
    }
}
