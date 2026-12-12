package com.hospital.service;

import com.hospital.entity.Customer;
import com.hospital.entity.ManualBill;
import com.hospital.entity.ManualBillLineItem;
import com.hospital.entity.User;
import com.hospital.repository.CustomerRepository;
import com.hospital.repository.ManualBillRepository;
import com.hospital.repository.UserRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ManualBillService {
    private static final BigDecimal MAX_GST_RATE = new BigDecimal("100");
    private static final BigDecimal MAX_BILL_AMOUNT = new BigDecimal("9999999999.99");

    private final ManualBillRepository billRepository;
    private final CustomerRepository customerRepository;
    private final UserRepository userRepository;

    public ManualBillService(
            ManualBillRepository billRepository,
            CustomerRepository customerRepository,
            UserRepository userRepository) {
        this.billRepository = billRepository;
        this.customerRepository = customerRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public List<ManualBill> listByHospital(Long hospitalId) {
        return billRepository.findByHospitalIdOrderByCreatedAtDesc(hospitalId);
    }

    @Transactional
    public ManualBill create(Long hospitalId, CreateManualBillRequest request) {
        ManualBill bill = new ManualBill();
        bill.setInvoiceNumber("TMP-" + UUID.randomUUID());
        bill.setHospitalId(hospitalId);
        applyBillDetails(bill, hospitalId, request);

        bill = billRepository.save(bill);
        bill.setInvoiceNumber(formatInvoiceNumber(bill.getId(), 'M'));
        return billRepository.save(bill);
    }

    @Transactional
    public ManualBill update(Long hospitalId, Long billId, CreateManualBillRequest request) {
        ManualBill bill = billRepository.findById(billId)
                .filter(existing -> Objects.equals(existing.getHospitalId(), hospitalId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Manual bill not found."));
        applyBillDetails(bill, hospitalId, request);
        return billRepository.save(bill);
    }

    private void applyBillDetails(ManualBill bill, Long hospitalId, CreateManualBillRequest request) {
        if (request == null || hospitalId == null || request.patientId() == null || request.doctorId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Hospital, patient, and doctor are required.");
        }
        Customer patient = customerRepository.findById(request.patientId())
                .filter(customer -> Objects.equals(customer.getHospitalId(), hospitalId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Patient not found."));
        User doctor = userRepository.findById(request.doctorId())
                .filter(user -> Objects.equals(user.getHospitalId(), hospitalId)
                        && "DOCTOR".equals(user.getRole()) && user.isActive())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Active doctor not found."));
        if (request.items() == null || request.items().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Add at least one treatment charge.");
        }

        List<ManualBillLineItem> items = request.items().stream().map(item -> {
            if (item == null || item.description() == null || item.description().isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Every charge needs a treatment description.");
            }
            if (item.amount() == null || item.amount().compareTo(BigDecimal.ZERO) <= 0
                    || item.amount().compareTo(MAX_BILL_AMOUNT) > 0) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Every treatment charge must be greater than zero and within the supported limit.");
            }
            return new ManualBillLineItem(item.description().trim(), item.amount().setScale(2, RoundingMode.HALF_UP));
        }).collect(Collectors.toCollection(ArrayList::new));

        BigDecimal subtotal = items.stream()
                .map(ManualBillLineItem::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (subtotal.compareTo(MAX_BILL_AMOUNT) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bill amount exceeds the supported limit.");
        }
        boolean gstApplicable = request.gstApplicable();
        BigDecimal gstRate = gstApplicable ? request.gstRate() : BigDecimal.ZERO;
        if (gstRate == null || gstRate.compareTo(BigDecimal.ZERO) < 0 || gstRate.compareTo(MAX_GST_RATE) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GST rate must be between 0 and 100 percent.");
        }
        BigDecimal gstAmount = gstApplicable
                ? subtotal.multiply(gstRate).divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.UNNECESSARY);
        BigDecimal totalAmount = subtotal.add(gstAmount);
        if (totalAmount.compareTo(MAX_BILL_AMOUNT) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bill amount exceeds the supported limit.");
        }

        bill.setHospitalId(hospitalId);
        bill.setPatientId(patient.getCustId());
        bill.setPatientName(patient.getCustName());
        bill.setPatientContact(patient.getCustContact());
        bill.setDoctorId(doctor.getUserId());
        bill.setDoctorName(doctor.getUserName());
        bill.setDoctorSpecialization(doctor.getSpecialization());
        bill.setDoctorContact(doctor.getContact());
        bill.getItems().clear();
        bill.getItems().addAll(items);
        bill.setSubtotal(subtotal);
        bill.setGstApplicable(gstApplicable);
        bill.setGstRate(gstRate);
        bill.setGstAmount(gstAmount);
        bill.setTotalAmount(totalAmount);
    }

    private String formatInvoiceNumber(Long id, char typePrefix) {
        long sequence = id;
        long letterValue = sequence / 10_000;
        if (letterValue >= 26L * 26 * 26) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Invoice number capacity exceeded.");
        }

        char[] prefix = new char[4];
        prefix[0] = typePrefix;
        for (int index = prefix.length - 1; index >= 1; index--) {
            prefix[index] = (char) ('A' + letterValue % 26);
            letterValue /= 26;
        }
        return new String(prefix) + String.format(java.util.Locale.ROOT, "%04d", sequence % 10_000);
    }

    public record LineItemRequest(String description, BigDecimal amount) {}
    public record CreateManualBillRequest(
            Long patientId,
            Long doctorId,
            List<LineItemRequest> items,
            boolean gstApplicable,
            BigDecimal gstRate) {}
}
