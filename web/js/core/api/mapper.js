// 로그인 폼과 위치 조회에 사용하는 화면 데이터와 서버 형식을 변환한다.
export function loginBody({ username, password }) {
    return new URLSearchParams({ username, password });
}

export function loginError({ status, headers }) {
    const attempts = headers.get('X-Login-Failures');
    const countLabel = attempts && /^\d+\/\d+$/.test(attempts) ? ' (' + attempts + ')' : '';
    if (status === 401) return Error('아이디 또는 비밀번호를 확인해 주세요.' + countLabel);
    if (status !== 429) return;
    const remaining = Number(headers.get('Retry-After'));
    const duration = Number(headers.get('X-Login-Lock-Seconds'));
    const error = Error('로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.');
    if (remaining > 0 && duration >= remaining && Number.isFinite(duration))
        error.wait = { until: Date.now() + remaining * 1000, duration: duration * 1000, countLabel };
    return error;
}

export function fromLocation(dto) {
    const longitude = dto.long ?? dto.lng;
    const lat = Number(dto.lat), lng = Number(longitude);
    if (!dto.lat || !longitude || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))
        throw Error('위치 좌표를 확인할 수 없습니다.');
    return { lat, lng };
}
