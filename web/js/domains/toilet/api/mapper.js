// 검색 서비스의 장소 ID와 저장된 화장실 ID를 구분한다.
function fromPlace(dto) {
    if (!dto) return dto;
    return {
        title: dto.title, roadAddress: dto.roadAddress, latitude: dto.latitude,
        longitude: dto.longitude, placeId: dto.placeId,
    };
}

export function fromToilet(dto) {
    if (dto == null) return dto;
    return {
        id: dto.id,
        editable: dto.editable,
        reportPending: dto.reportPending,
        floor: dto.floor,
        memo: dto.memo,
        rating: dto.score,
        hasPaper: dto.paperAvailable,
        access: {
            man: { password: dto.manPW, needsKey: dto.manNeedKey },
            woman: { password: dto.womanPW, needsKey: dto.womanNeedKey },
        },
    };
}

// 검색 결과와 저장된 화장실을 공통 지도가 읽는 장소 형식으로 변환한다.
export function toPlace(item, searching) {
    if (!searching) return { place: fromPlace(item.placeInfoDTO), data: fromToilet(item) };
    return {
        place: {
            title: item.place_name,
            roadAddress: item.road_address_name || item.address_name,
            latitude: item.y, longitude: item.x, placeId: item.id,
        },
        data: fromToilet(item.toiletDTO),
    };
}

export function listBody({ keyword, center, page, count, filter }) {
    return keyword
        ? { keyword, latitude: String(center.lat), longitude: String(center.lng), start: page, count }
        : { lat: center.lat, lng: center.lng, page, count, filter };
}

export function fromPage(result, { keyword, count, page }) {
    const first = result[0];
    const last = keyword && (first?._end || first?.is_end || page + 1 >= 45);
    return { items: result.map(item => toPlace(item, !!keyword)), ended: result.length < count || !!last };
}

// 등록·수정 폼의 층수, 별점, 휴지 비치 여부와 출입 정보를 서버 요청 형식으로 바꾼다.
export function saveBody({ place, floor, rating, memo, hasPaper, access }, id, reportId) {
    const body = {
        place_id: place.placeId, title: place.title, roadAddress: place.roadAddress,
        latitude: place.latitude, longitude: place.longitude,
        floor, score: rating, memo, paperAvailable: hasPaper,
        manNeedKey: access.man.needsKey, manPW: access.man.password,
        womanNeedKey: access.woman.needsKey, womanPW: access.woman.password,
    };
    if (id !== undefined) body.id = id;
    if (reportId !== undefined) body.reportId = reportId;
    return body;
}

export const deleteBody = id => ({ id });
export const reportBody = (recordId, message) => ({ toiletId: recordId, message });
export const reportTarget = (recordId, id) => id === undefined ? { toiletId: recordId } : { id, toiletId: recordId };
export const inboxQuery = page => new URLSearchParams({ page }).toString();

export function fromReport(dto) {
    return {
        id: dto.id, recordId: dto.toiletId, message: dto.message, title: dto.title,
        roadAddress: dto.roadAddress, floor: dto.floor, createdAt: dto.createdAt,
        reporterName: dto.reporterName, reporterUsername: dto.reporterUsername,
    };
}
