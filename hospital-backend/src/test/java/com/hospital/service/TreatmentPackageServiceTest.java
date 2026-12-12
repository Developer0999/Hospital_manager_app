package com.hospital.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.hospital.entity.TreatmentPackage;
import com.hospital.entity.TreatmentPackageTransaction;
import com.hospital.repository.AppointmentRepository;
import com.hospital.repository.CustomerRepository;
import com.hospital.repository.TreatmentPackageRepository;
import com.hospital.repository.TreatmentPackageTransactionRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.mockito.ArgumentCaptor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.web.server.ResponseStatusException;

class TreatmentPackageServiceTest {
    @Mock
    private TreatmentPackageRepository packageRepository;
    @Mock
    private TreatmentPackageTransactionRepository transactionRepository;
    @Mock
    private CustomerRepository customerRepository;
    @Mock
    private AppointmentRepository appointmentRepository;

    private TreatmentPackageService service;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        service = new TreatmentPackageService(packageRepository, transactionRepository, customerRepository, appointmentRepository);
    }

    @Test
    void listByHospitalIncludesVisitChargesInCollectedAndPendingAmounts() {
        TreatmentPackage treatmentPackage = activePackage();
        TreatmentPackageTransaction payment = transaction("PAYMENT", "4000.00");
        TreatmentPackageTransaction charge = transaction("CHARGE", "1000.00");
        when(packageRepository.findByHospitalIdOrderByCreatedAtDesc(3L)).thenReturn(List.of(treatmentPackage));
        when(transactionRepository.findByTreatmentPackageIdOrderByCreatedAtDesc(12L))
                .thenReturn(List.of(payment, charge));

        Map<String, Object> result = service.listByHospital(3L).get(0);

        assertEquals(new BigDecimal("5000.00"), result.get("collectedAmount"));
        assertEquals(new BigDecimal("4000.00"), result.get("paymentAmount"));
        assertEquals(new BigDecimal("1000.00"), result.get("chargesAmount"));
        assertEquals(new BigDecimal("5000.00"), result.get("pendingAmount"));
        assertEquals(new BigDecimal("3000.00"), result.get("availableBalance"));
        assertFalse(result.containsKey("dueAmount"));
    }

    @Test
    void visitChargeIsRecordedOnlyOnceForAnAppointment() {
        when(packageRepository.findById(12L)).thenReturn(Optional.of(activePackage()));
        when(transactionRepository.existsByAppointmentIdAndTransactionType(88L, "CHARGE")).thenReturn(true);

        service.recordVisitCharge(12L, 88L, 3L, 7L, new BigDecimal("1200.00"), "Dr. Test");

        verify(transactionRepository, never()).save(any(TreatmentPackageTransaction.class));
    }

    @Test
    void visitChargeCannotBeAddedToCompletedPackage() {
        TreatmentPackage completedPackage = activePackage();
        completedPackage.setStatus("COMPLETED");
        when(packageRepository.findById(12L)).thenReturn(Optional.of(completedPackage));

        assertThrows(ResponseStatusException.class, () -> service.recordVisitCharge(
                12L, 88L, 3L, 7L, new BigDecimal("1200.00"), "Dr. Test"));
        verify(transactionRepository, never()).save(any(TreatmentPackageTransaction.class));
    }

    @Test
    void visitChargeIsPersistedAsPackageLedgerTransaction() {
        when(packageRepository.findById(12L)).thenReturn(Optional.of(activePackage()));
        when(transactionRepository.existsByAppointmentIdAndTransactionType(88L, "CHARGE")).thenReturn(false);

        service.recordVisitCharge(12L, 88L, 3L, 7L, new BigDecimal("1200.00"), "Dr. Test");

        ArgumentCaptor<TreatmentPackageTransaction> transactionCaptor =
                ArgumentCaptor.forClass(TreatmentPackageTransaction.class);
        verify(transactionRepository).save(transactionCaptor.capture());
        TreatmentPackageTransaction savedTransaction = transactionCaptor.getValue();
        assertEquals(12L, savedTransaction.getTreatmentPackageId());
        assertEquals(88L, savedTransaction.getAppointmentId());
        assertEquals("CHARGE", savedTransaction.getTransactionType());
        assertEquals(new BigDecimal("1200.00"), savedTransaction.getAmount());
    }

    @Test
    void deletesPackageWithoutTransactionsOrAppointments() {
        when(packageRepository.findById(12L)).thenReturn(Optional.of(activePackage()));
        when(transactionRepository.existsByTreatmentPackageId(12L)).thenReturn(false);
        when(appointmentRepository.existsByTreatmentPackageId(12L)).thenReturn(false);

        service.delete(12L);

        verify(packageRepository).deleteById(12L);
    }

    @Test
    void refusesToDeletePackageWithTransactionHistory() {
        when(packageRepository.findById(12L)).thenReturn(Optional.of(activePackage()));
        when(transactionRepository.existsByTreatmentPackageId(12L)).thenReturn(true);

        assertThrows(ResponseStatusException.class, () -> service.delete(12L));

        verify(packageRepository, never()).deleteById(12L);
    }

    @Test
    void updatesPackageNameDetailsAndPriceWithoutReplacingLedgerFields() {
        TreatmentPackage existing = activePackage();
        when(packageRepository.findById(12L)).thenReturn(Optional.of(existing));
        when(packageRepository.save(existing)).thenReturn(existing);
        when(transactionRepository.findByTreatmentPackageIdOrderByCreatedAtDesc(12L)).thenReturn(List.of());

        TreatmentPackage update = new TreatmentPackage();
        update.setTreatmentName("Updated Root Canal");
        update.setPackagePrice(new BigDecimal("12000.00"));
        update.setDetails("Updated details");
        Map<String, Object> result = service.update(12L, update);

        assertEquals("Updated Root Canal", result.get("treatmentName"));
        assertEquals(new BigDecimal("12000.00"), result.get("packagePrice"));
        assertEquals("Updated details", result.get("details"));
        assertEquals(7L, result.get("customerId"));
        assertEquals("ACTIVE", result.get("status"));
    }

    @Test
    void updatesPackageStatusToInactive() {
        TreatmentPackage existing = activePackage();
        when(packageRepository.findById(12L)).thenReturn(Optional.of(existing));
        when(packageRepository.save(existing)).thenReturn(existing);
        when(transactionRepository.findByTreatmentPackageIdOrderByCreatedAtDesc(12L)).thenReturn(List.of());

        TreatmentPackage update = new TreatmentPackage();
        update.setTreatmentName("Root Canal");
        update.setPackagePrice(new BigDecimal("10000.00"));
        update.setStatus("inactive");

        Map<String, Object> result = service.update(12L, update);

        assertEquals("INACTIVE", result.get("status"));
    }

    @Test
    void rejectsUnsupportedPackageStatus() {
        TreatmentPackage existing = activePackage();
        when(packageRepository.findById(12L)).thenReturn(Optional.of(existing));

        TreatmentPackage update = new TreatmentPackage();
        update.setTreatmentName("Root Canal");
        update.setPackagePrice(new BigDecimal("10000.00"));
        update.setStatus("COMPLETED");

        assertThrows(ResponseStatusException.class, () -> service.update(12L, update));
        verify(packageRepository, never()).save(any(TreatmentPackage.class));
    }

    private TreatmentPackage activePackage() {
        TreatmentPackage treatmentPackage = new TreatmentPackage();
        treatmentPackage.setId(12L);
        treatmentPackage.setHospitalId(3L);
        treatmentPackage.setCustomerId(7L);
        treatmentPackage.setTreatmentName("Root Canal");
        treatmentPackage.setPackagePrice(new BigDecimal("10000.00"));
        treatmentPackage.setStatus("ACTIVE");
        return treatmentPackage;
    }

    private TreatmentPackageTransaction transaction(String type, String amount) {
        TreatmentPackageTransaction transaction = new TreatmentPackageTransaction();
        transaction.setTransactionType(type);
        transaction.setAmount(new BigDecimal(amount));
        return transaction;
    }
}
