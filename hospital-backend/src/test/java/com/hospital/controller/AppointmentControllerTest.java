package com.hospital.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.when;

import com.hospital.entity.Appointment;
import com.hospital.repository.AppointmentRepository;
import com.hospital.service.TreatmentPackageService;
import java.math.BigDecimal;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;

class AppointmentControllerTest {
    @Mock
    private AppointmentRepository appointmentRepository;
    @Mock
    private TreatmentPackageService treatmentPackageService;

    private AppointmentController controller;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        controller = new AppointmentController(appointmentRepository, treatmentPackageService);
    }

    @Test
    void deductsConsultationFeeWhenPackageAppointmentIsMarkedPaid() {
        Appointment existing = packageAppointment();
        Appointment updated = packageAppointment();
        updated.setPaymentStatus("Paid");
        when(appointmentRepository.findById(5L)).thenReturn(Optional.of(existing));
        when(appointmentRepository.save(updated)).thenReturn(updated);

        Appointment response = controller.update(5L, updated);

        assertEquals("Paid", response.getPaymentStatus());
        verify(treatmentPackageService).recordVisitCharge(
                eq(12L), eq(5L), eq(3L), eq(7L), eq(new BigDecimal("800.0")), eq(null));
    }

    @Test
    void requiresConsultationFeeBeforeMarkingPackageAppointmentPaid() {
        Appointment existing = packageAppointment();
        Appointment updated = packageAppointment();
        updated.setFees(null);
        updated.setPaymentStatus("Paid");
        when(appointmentRepository.findById(5L)).thenReturn(Optional.of(existing));

        assertThrows(ResponseStatusException.class, () -> controller.update(5L, updated));

        verify(appointmentRepository, never()).save(updated);
    }

    @Test
    void ensuresPackageChargeExistsWhenPaidAppointmentIsSavedAgain() {
        Appointment existing = packageAppointment();
        existing.setPaymentStatus("Paid");
        Appointment updated = packageAppointment();
        updated.setPaymentStatus("Paid");
        when(appointmentRepository.findById(5L)).thenReturn(Optional.of(existing));
        when(appointmentRepository.save(updated)).thenReturn(updated);

        controller.update(5L, updated);

        verify(treatmentPackageService).recordVisitCharge(
                eq(12L), eq(5L), eq(3L), eq(7L), eq(new BigDecimal("800.0")), eq(null));
    }

    @Test
    void completingPackageAppointmentWithPendingPaymentDoesNotDeductFee() {
        Appointment appointment = packageAppointment();
        when(appointmentRepository.findById(5L)).thenReturn(Optional.of(appointment));
        when(appointmentRepository.save(appointment)).thenReturn(appointment);

        ResponseEntity<Appointment> response = controller.updateStatus(5L, "Completed");

        assertEquals("Completed", response.getBody().getStatus());
        verify(treatmentPackageService, never()).recordVisitCharge(
                eq(12L), eq(5L), eq(3L), eq(7L), eq(new BigDecimal("800.0")), eq(null));
    }

    @Test
    void allowsEditingAppointmentLinkedToPackageWithoutRevalidatingUnchangedPackage() {
        Appointment existing = packageAppointment();
        existing.setStatus("Completed");
        Appointment updated = packageAppointment();
        updated.setStatus("Completed");
        updated.setReason("Updated visit note");
        when(appointmentRepository.findById(5L)).thenReturn(Optional.of(existing));
        when(appointmentRepository.save(updated)).thenReturn(updated);

        Appointment response = controller.update(5L, updated);

        assertEquals("Updated visit note", response.getReason());
        verify(treatmentPackageService, never()).validateAppointmentPackage(
                eq(12L), eq(3L), eq(7L));
    }

    private Appointment packageAppointment() {
        Appointment appointment = new Appointment();
        appointment.setAppointmentId(5L);
        appointment.setHospitalId(3L);
        appointment.setCustomerId(7L);
        appointment.setTreatmentPackageId(12L);
        appointment.setFees(800.0);
        appointment.setStatus("Confirmed");
        appointment.setPaymentStatus("Pending");
        return appointment;
    }
}
