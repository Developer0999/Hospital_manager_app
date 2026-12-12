package com.hospital.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.hospital.entity.Customer;
import com.hospital.entity.ManualBill;
import com.hospital.entity.User;
import com.hospital.repository.CustomerRepository;
import com.hospital.repository.ManualBillRepository;
import com.hospital.repository.UserRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.springframework.web.server.ResponseStatusException;

class ManualBillServiceTest {
    @Mock
    private ManualBillRepository billRepository;
    @Mock
    private CustomerRepository customerRepository;
    @Mock
    private UserRepository userRepository;

    private ManualBillService service;

    @BeforeEach
    void setUp() {
        MockitoAnnotations.openMocks(this);
        service = new ManualBillService(billRepository, customerRepository, userRepository);
    }

    @Test
    void createsItemizedBillAndCalculatesGst() {
        when(customerRepository.findById(7L)).thenReturn(Optional.of(patient(3L)));
        when(userRepository.findById(9L)).thenReturn(Optional.of(doctor(3L)));
        when(billRepository.save(any(ManualBill.class))).thenAnswer(invocation -> {
            ManualBill bill = invocation.getArgument(0);
            if (bill.getId() == null) bill.setId(1L);
            return bill;
        });
        var request = new ManualBillService.CreateManualBillRequest(
                7L,
                9L,
                List.of(
                        new ManualBillService.LineItemRequest("Tooth Cleaning", new BigDecimal("2000")),
                        new ManualBillService.LineItemRequest("Tooth Polish", new BigDecimal("1500"))),
                true,
                new BigDecimal("18"));

        service.create(3L, request);

        ArgumentCaptor<ManualBill> billCaptor = ArgumentCaptor.forClass(ManualBill.class);
        verify(billRepository, times(2)).save(billCaptor.capture());
        ManualBill savedBill = billCaptor.getAllValues().get(1);
        assertEquals("Patient Test", savedBill.getPatientName());
        assertEquals(2, savedBill.getItems().size());
        assertEquals(new BigDecimal("3500.00"), savedBill.getSubtotal());
        assertEquals(new BigDecimal("630.00"), savedBill.getGstAmount());
        assertEquals(new BigDecimal("4130.00"), savedBill.getTotalAmount());
        assertEquals("Dr. Test", savedBill.getDoctorName());
        assertEquals("DDS", savedBill.getDoctorSpecialization());
        assertEquals("MAAA0001", savedBill.getInvoiceNumber());
    }

    @Test
    void createsBillWithoutGstWhenNotApplicable() {
        when(customerRepository.findById(7L)).thenReturn(Optional.of(patient(3L)));
        when(userRepository.findById(9L)).thenReturn(Optional.of(doctor(3L)));
        when(billRepository.save(any(ManualBill.class))).thenAnswer(invocation -> {
            ManualBill bill = invocation.getArgument(0);
            if (bill.getId() == null) bill.setId(2L);
            return bill;
        });
        var request = new ManualBillService.CreateManualBillRequest(
                7L,
                9L,
                List.of(new ManualBillService.LineItemRequest("Checkup", new BigDecimal("500"))),
                false,
                BigDecimal.ZERO);

        service.create(3L, request);

        ArgumentCaptor<ManualBill> billCaptor = ArgumentCaptor.forClass(ManualBill.class);
        verify(billRepository, times(2)).save(billCaptor.capture());
        ManualBill savedBill = billCaptor.getAllValues().get(1);
        assertEquals(new BigDecimal("0.00"), savedBill.getGstAmount());
        assertEquals(new BigDecimal("500.00"), savedBill.getTotalAmount());
        assertEquals("MAAA0002", savedBill.getInvoiceNumber());
    }

    @Test
    void updatesManualBillDetailsAndKeepsInvoiceNumber() {
        ManualBill existing = new ManualBill();
        existing.setId(18L);
        existing.setHospitalId(3L);
        existing.setInvoiceNumber("MAAA0018");
        when(billRepository.findById(18L)).thenReturn(Optional.of(existing));
        when(customerRepository.findById(7L)).thenReturn(Optional.of(patient(3L)));
        when(userRepository.findById(9L)).thenReturn(Optional.of(doctor(3L)));
        when(billRepository.save(existing)).thenReturn(existing);
        var request = new ManualBillService.CreateManualBillRequest(
                7L,
                9L,
                List.of(new ManualBillService.LineItemRequest("Updated cleaning", new BigDecimal("2500"))),
                false,
                BigDecimal.ZERO);

        ManualBill updated = service.update(3L, 18L, request);

        assertEquals("MAAA0018", updated.getInvoiceNumber());
        assertEquals("Updated cleaning", updated.getItems().get(0).getDescription());
        assertEquals(new BigDecimal("2500.00"), updated.getTotalAmount());
        verify(billRepository).save(existing);
    }

    @Test
    void refusesToCreateBillForPatientFromAnotherHospital() {
        when(customerRepository.findById(7L)).thenReturn(Optional.of(patient(4L)));
        var request = new ManualBillService.CreateManualBillRequest(
                7L,
                9L,
                List.of(new ManualBillService.LineItemRequest("Checkup", new BigDecimal("500"))),
                false,
                BigDecimal.ZERO);

        assertThrows(ResponseStatusException.class, () -> service.create(3L, request));
        verify(billRepository, never()).save(any(ManualBill.class));
    }

    private Customer patient(Long hospitalId) {
        Customer patient = new Customer();
        patient.setCustId(7L);
        patient.setHospitalId(hospitalId);
        patient.setCustName("Patient Test");
        patient.setCustContact("9876543210");
        return patient;
    }

    private User doctor(Long hospitalId) {
        User doctor = new User();
        doctor.setUserId(9L);
        doctor.setHospitalId(hospitalId);
        doctor.setUserName("Dr. Test");
        doctor.setSpecialization("DDS");
        doctor.setContact("1234567890");
        doctor.setRole("DOCTOR");
        return doctor;
    }
}
