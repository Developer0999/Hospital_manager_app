package com.hospital.repository;

import com.hospital.entity.TreatmentPackage;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface TreatmentPackageRepository extends JpaRepository<TreatmentPackage, Long> {
    List<TreatmentPackage> findByHospitalIdOrderByCreatedAtDesc(Long hospitalId);
    List<TreatmentPackage> findByHospitalIdAndCustomerIdAndStatusOrderByCreatedAtDesc(
            Long hospitalId, Long customerId, String status);
}
