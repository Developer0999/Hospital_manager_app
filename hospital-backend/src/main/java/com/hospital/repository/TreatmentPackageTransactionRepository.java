package com.hospital.repository;

import com.hospital.entity.TreatmentPackageTransaction;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TreatmentPackageTransactionRepository extends JpaRepository<TreatmentPackageTransaction, Long> {
    List<TreatmentPackageTransaction> findByTreatmentPackageIdOrderByCreatedAtDesc(Long treatmentPackageId);
    boolean existsByTreatmentPackageId(Long treatmentPackageId);
    boolean existsByAppointmentIdAndTransactionType(Long appointmentId, String transactionType);
}
