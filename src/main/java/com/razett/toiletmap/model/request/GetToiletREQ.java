package com.razett.toiletmap.model.request;

import lombok.Data;

@Data
public class GetToiletREQ {
    public enum Filter { ALL, PAPER, RATED }
    private Filter filter = Filter.ALL;
    private Double lat;
    private Double lng;
    private int page;
    private int count;
}
