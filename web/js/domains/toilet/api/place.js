import { post } from '../../../core/http.js';
import { place } from './endpoints.js';
import { listBody, fromPage, saveBody, fromToilet, deleteBody } from './mapper.js';

// 검색어가 있으면 장소를 검색하고, 없으면 기준 좌표 주변의 저장된 화장실을 조회한다.
export async function loadPlaces(params, request = post) {
    const path = params.keyword ? place.search : place.nearby;
    try {
        return fromPage(await request(path, listBody(params), params.signal), params);
    } catch (error) {
        if (params.keyword && error.status === 502)
            throw Error('장소 검색 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        throw error;
    }
}

export const createPlace = model => post(place.create, saveBody(model));
export const deletePlace = id => post(place.remove, deleteBody(id));

export async function updatePlace(model, id, reportId) {
    const saved = fromToilet(await post(place.update, saveBody(model, id, reportId)));
    if (String(saved?.id) !== String(id))
        throw Error('수정 결과를 확인하지 못했습니다. 목록을 다시 확인해 주세요.');
    return saved;
}
