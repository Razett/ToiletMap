import { startPlaceMap } from '../core/map.js?v=273';
import { createToiletDomain } from '../domains/toilet/index.js';

// 지도 시작 · 공통 지도에 화장실 목록, 마커, 편집 기능을 연결한다.
startPlaceMap(createToiletDomain);
