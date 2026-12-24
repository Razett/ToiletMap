package com.razett.toiletmap.entity;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "toilet_supply")
@Getter
@NoArgsConstructor
@AllArgsConstructor
public class ToiletSupply {
    @Id
    private Long toiletId;
    @Column(nullable = false)
    private boolean paperAvailable;
}
