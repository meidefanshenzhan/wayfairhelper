(() => {
  // The product page loads sales and view counts together, outside GraphQL.
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    const page = location.href;
    this.addEventListener('loadend', () => {
      if (location.href !== page || this.status !== 200 ||
          !/^https:\/\/api[.\w-]*\.taggstar\.com\/api\/v\d+\/key\/wayfaircom\/product\//i.test(this.responseURL)) return;
      try {
        const data = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
        for (const group of data.socialProof || []) {
          for (const entry of group.messages || []) {
            const message = entry.message?.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ');
            if (!/\bsold\b/i.test(message)) continue;
            emit('wayfair-sales-message', page, { sku: group.product.id, message });
          }
        }
      } catch { /* A partial response can still be read from the rendered badge. */ }
    }, {once:true});
    return Reflect.apply(send, this, args);
  };
  const originalFetch = window.fetch;
  const operation = 'reviewsListPossibleMPLDataByNodeIdQuery';
  let source;
  let oldestRunning = false;

  function emit(type, page, values) {
    window.dispatchEvent(new CustomEvent(type, {
      detail: JSON.stringify({ page, ...values })
    }));
  }

  async function getReviews(response) {
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const { data } = await response.clone().json();
    const reviews = data?.listingVariant?.reviewslist?.reviews;
    if (!Array.isArray(reviews?.edges)) throw new Error('评论响应缺少数据');
    return reviews;
  }

  function showLatest(page, variables, reviews) {
    const filter = variables.filter;
    if (filter && Object.values(filter).some(value => value != null)) return;
    emit('wayfair-latest-review-dates', page, {
      filter: JSON.stringify(filter ?? null),
      continued: Boolean(variables.afterReview),
      total: reviews.totalCount,
      records: reviews.edges.map(({ node }) => [node?.reviewId, node?.formattedDate])
    });
  }

  function requestPage(current, afterReview, firstReview) {
    const variables = {
      ...current.payload.variables,
      sort: 'DATE_DESC',
      filter: null,
      afterReview,
      firstReview
    };
    const body = JSON.stringify({ ...current.payload, variables });
    return Reflect.apply(originalFetch, window, [current.request, { body }]).then(getReviews);
  }

  window.fetch = function (...args) {
    const [input, init] = args;
    const page = location.href;
    let request;
    try {
      const url = new URL(input instanceof Request ? input.url : input, page);
      if (url.origin === location.origin && url.pathname === '/federation/graphql') {
        request = new Request(input instanceof Request ? input.clone() : url, init);
      }
    } catch {
      // Leave the original page request in charge of handling invalid fetch inputs.
    }
    const result = Reflect.apply(originalFetch, this, args);
    if (!request || request.method !== 'POST') return result;

    async function capture() {
      const payload = JSON.parse(await request.clone().text());
      if (payload.operationName !== operation || page !== location.href) return;
      const reviews = await getReviews(await result);
      if (page !== location.href) return;
      const { variables } = payload;
      if (variables.sort === 'DATE_DESC') showLatest(page, variables, reviews);
      if (source?.page === page && source.payload.variables.nodeId === variables.nodeId) return;

      source = { page, payload, request };
      emit('wayfair-review-progress', page, { total: reviews.totalCount, ready: true });
      if (variables.sort === 'DATE_DESC' && !variables.afterReview &&
          !Object.values(variables.filter ?? {}).some(value => value != null)) return;
      const current = source;
      const latest = await requestPage(current, null, 10);
      if (current === source && page === location.href) {
        showLatest(page, { filter: null }, latest);
      }
    }
    capture().catch(() => {});
    return result;
  };

  window.addEventListener('wayfair-find-first-review', async () => {
    const current = source;
    const page = location.href;
    if (oldestRunning || current?.page !== page) return;
    oldestRunning = true;
    try {
      let cursor = null;
      const seen = new Set();
      let oldest;
      for (let index = 0; index < 100; index++) {
        if (location.href !== page || current !== source) return;
        const reviews = await requestPage(current, cursor, 50);
        if (location.href !== page || current !== source) return;
        for (const { node } of reviews.edges) {
          if (!node?.reviewId || seen.has(node.reviewId)) continue;
          seen.add(node.reviewId);
          const date = node.formattedDate;
          if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(date)) continue;
          const [month, day, year] = date.split('/');
          const iso = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
          if (!oldest || iso < oldest) oldest = iso;
        }
        if (reviews.pageInfo?.hasNextPage === false) {
          if (!oldest) throw new Error('评论没有有效日期');
          emit('wayfair-review-progress', page, { total: reviews.totalCount, oldest });
          return;
        }
        const next = reviews.pageInfo?.endCursor;
        if (!next || next === cursor) throw new Error('无法继续翻页');
        cursor = next;
        emit('wayfair-review-progress', page, { message: `已查阅 ${seen.size} 条评论，正在查找首评…`, busy: true });
        await new Promise(resolve => setTimeout(resolve, 350));
      }
      throw new Error('已达到本次翻页上限');
    } catch (error) {
      if (location.href === page) emit('wayfair-review-progress', page, {
        message: `未能确认首评日期（${error.message}）。可手动填写。`
      });
    } finally {
      oldestRunning = false;
    }
  });
})();
