import { $ } from './common.js';

// 로그인은 폼 형식으로, 나머지 요청은 JSON으로 보내고 인증 만료와 응답 오류를 공통 처리한다.
export async function post(path, data, signal, { mapError } = {}) {
    const form = data instanceof URLSearchParams;
    let response;
    try {
        response = await fetch(path, {
            method: 'POST',
            signal,
            cache: 'no-store',
            headers: {
                Accept: 'application/json',
                'X-XSRF-TOKEN': $('meta[name=csrf]').content,
                'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json',
            },
            body: form ? data : JSON.stringify(data),
        });
    } catch (error) {
        if (signal?.aborted) throw error;
        throw Error('네트워크 연결을 확인해 주세요.');
    }
    const type = response.headers.get('content-type') || '';
    if (!response.ok || response.redirected || (response.status !== 204 && !type.includes('json'))) {
        console.warn('API', path, data?.page, response.status, response.url ? new URL(response.url).pathname : path, type);
    }
    if (response.redirected) throw Error('인증 상태가 변경됐습니다. 화면을 새로고침해 주세요.');
    if (!response.ok && mapError) {
        const error = mapError(response);
        if (error) throw error;
    }
    if (response.status === 401) {
        location.replace('/login');
        throw Error('다시 로그인해 주세요.');
    }
    if (response.status === 403) throw Error('인증 정보가 변경됐습니다. 화면을 새로고침해 주세요.');
    if (!response.ok)
        throw Object.assign(Error('요청을 처리하지 못했습니다. 다시 시도해 주세요.'), { status: response.status });
    if (response.status === 204) return null;
    if (!type.includes('json')) throw Error('서버 응답 형식이 올바르지 않습니다.');
    return response.json();
}
