package com.hospital.controller;

import com.hospital.entity.TreatmentPackage;
import com.hospital.service.TreatmentPackageService;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/treatment-packages")
@CrossOrigin(origins = "*")
public class TreatmentPackageController {
    private final TreatmentPackageService treatmentPackageService;

    public TreatmentPackageController(TreatmentPackageService treatmentPackageService) {
        this.treatmentPackageService = treatmentPackageService;
    }

    @GetMapping("/hospital/{hospitalId}")
    public List<Map<String, Object>> listByHospital(@PathVariable Long hospitalId) {
        return treatmentPackageService.listByHospital(hospitalId);
    }

    @GetMapping("/hospital/{hospitalId}/patient/{customerId}/active")
    public List<Map<String, Object>> listActiveByPatient(
            @PathVariable Long hospitalId, @PathVariable Long customerId) {
        return treatmentPackageService.listActiveByPatient(hospitalId, customerId);
    }

    @PostMapping
    public Map<String, Object> create(@RequestBody TreatmentPackage treatmentPackage) {
        return treatmentPackageService.create(treatmentPackage);
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(
            @PathVariable Long id, @RequestBody TreatmentPackage treatmentPackage) {
        return treatmentPackageService.update(id, treatmentPackage);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        treatmentPackageService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/payments")
    public Map<String, Object> recordPayment(@PathVariable Long id, @RequestBody PaymentRequest payment) {
        return treatmentPackageService.recordPayment(id, payment.amount(), payment.recordedBy(), payment.note());
    }

    @PatchMapping("/{id}/complete")
    public Map<String, Object> complete(@PathVariable Long id) {
        return treatmentPackageService.complete(id);
    }

    public record PaymentRequest(BigDecimal amount, String recordedBy, String note) {}
}
