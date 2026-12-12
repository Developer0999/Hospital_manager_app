package com.hospital.repository;

import com.hospital.entity.ManualBill;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ManualBillRepository extends JpaRepository<ManualBill, Long> {
    List<ManualBill> findByHospitalIdOrderByCreatedAtDesc(Long hospitalId);
}
