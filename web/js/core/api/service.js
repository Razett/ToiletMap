import { post } from '../http.js';
import { endpoints } from './endpoints.js';
import { loginBody, loginError, fromLocation } from './mapper.js';

export function login(credentials) {
    return post(endpoints.login, loginBody(credentials), undefined, { mapError: loginError });
}

// GPS 좌표를 얻지 못했을 때 사용할 대략적인 위치를 서버에서 조회한다.
export async function getApproximateLocation() {
    return fromLocation(await post(endpoints.location, {}));
}
