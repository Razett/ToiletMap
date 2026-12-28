// 화장실 조회·편집 및 정정 신고에 사용하는 서버 주소를 관리한다.
export const place = {
    nearby: '/rest/place/nearby',
    search: '/rest/place/search',
    create: '/rest/place/add',
    update: '/rest/place/update',
    remove: '/rest/place/delete',
};

export const report = {
    count: '/rest/reports/count',
    submit: '/rest/reports/submit',
    inbox: '/rest/reports/inbox',
    entry: '/rest/reports/entry',
    pending: '/rest/reports/pending',
    resolve: '/rest/reports/resolve',
};
