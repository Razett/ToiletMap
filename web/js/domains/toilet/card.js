import { $ } from '../../core/common.js';

export const labels = {
    heading: '저장한 화장실',
    add: '＋ 화장실 추가',
    filter: '화장실 필터',
    filteredEmpty: '조건에 맞는 화장실이 없습니다. 다른 필터를 선택해 보세요.',
    empty: '저장한 화장실이 없습니다. 상단 돋보기로 장소를 검색해 보세요.',
};

function floorSuffix(floor) {
    return floor == null ? '' : ' · ' + (floor < 0 ? '지하 ' : '') + Math.abs(floor) + '층';
}

export function markerAddress(place, data) {
    return (place.roadAddress || '주소 정보 없음') + floorSuffix(data?.floor);
}

// 목록 카드 · 검색한 장소와 저장한 화장실에 표시할 정보를 구분한다.
export function renderCard({ pick, heading, detail, place, data, element }) {
    pick.querySelector('small').textContent = place.roadAddress || '주소 정보 없음';
    pick.querySelector('.codes')?.remove();
    const codes = element('span', '', 'codes');
    for (const [key, label] of [
        ['man', '남'],
        ['woman', '여'],
    ]) {
        codes.append(
            element(
                'span',
                label + ' · ' + (data.access[key].needsKey ? '열쇠 필요' : data.access[key].password || '없음')
            )
        );
    }
    if (data.floor != null)
        pick.querySelector('small').append(element('span', floorSuffix(data.floor), 'floor'));
    heading.querySelector('.rating')?.remove();
    if (data.rating > 0) {
        const rating = element('span', Number(data.rating).toFixed(1), 'rating');
        rating.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2 15.1 8.4 22.1 9.4 17 14.4 18.2 21.4 12 18 5.8 21.4 7 14.4 1.9 9.4 8.9 8.4Z"/>
                </svg>`);
        rating.setAttribute('aria-label', '5점 만점에 ' + data.rating + '점');
        heading.append(rating);
    }
    heading.querySelector('.paper-icon')?.remove();
    if (data.hasPaper) {
        const paper = element('span', '', 'paper-icon');
        paper.append($('#paper-icon').content.cloneNode(true));
        paper.setAttribute('role', 'img');
        paper.setAttribute('aria-label', '휴지 비치');
        paper.title = '휴지 비치';
        heading.append(paper);
    }
    pick.append(codes);
    detail.textContent = data.memo || '';
}

export function markerLabel(place, data) {
    return place.title + (data?.rating ? ' · ' + Number(data.rating).toFixed(1) + '점' : '');
}

// 겹친 마커를 눌렀을 때 선택 목록에 화장실별 추가 정보를 표시한다.
export function appendClusterInfo(button, row) {
    const rating = row.querySelector('.rating');
    if (rating) button.append(' ', rating.cloneNode(true));
}

// 마커 모양 · 저장 여부와 선택 상태에 맞는 지도 아이콘을 만든다.
export function markerIcon(maps, data, active) {
    return {
        content:
            '<div class="pin-target"><div class="place-pin ' +
            (active ? 'active' : data ? 'saved' : 'search') +
            '" aria-hidden="true">' +
            (data
                ? '<svg viewBox="0 0 24 24" stroke-width="2"><circle cx="6" cy="5" r="1.3" fill="currentColor"/><circle cx="18" cy="5" r="1.3" fill="currentColor"/><path d="M3 14V9h6v5M5 10v10m2-10v10M12 3v18m6-13-4 8h8l-4-8Zm0 8v4"/></svg>'
                : '<svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>') +
            '</div></div>',
        size: new maps.Size(44, 46),
        anchor: new maps.Point(22, 46),
    };
}
