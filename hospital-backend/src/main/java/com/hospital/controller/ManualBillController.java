package com.hospital.controller;

import com.hospital.entity.ManualBill;
import com.hospital.service.ManualBillService;
import com.hospital.service.ManualBillService.CreateManualBillRequest;
import java.util.List;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/billing/manual")
@CrossOrigin(origins = "*")
public class ManualBillController {
    private final ManualBillService manualBillService;

    public ManualBillController(ManualBillService manualBillService) {
        this.manualBillService = manualBillService;
    }

    @GetMapping("/hospital/{hospitalId}")
    public List<ManualBill> listByHospital(@PathVariable Long hospitalId) {
        return manualBillService.listByHospital(hospitalId);
    }

    @PostMapping("/hospital/{hospitalId}")
    public ManualBill create(
            @PathVariable Long hospitalId,
            @RequestBody CreateManualBillRequest request) {
        return manualBillService.create(hospitalId, request);
    }

    @PutMapping("/hospital/{hospitalId}/{billId}")
    public ManualBill update(
            @PathVariable Long hospitalId,
            @PathVariable Long billId,
            @RequestBody CreateManualBillRequest request) {
        return manualBillService.update(hospitalId, billId, request);
    }
}
