/** 공개 여부는 actions가 결정한다. 여기는 만들어진 URL을 전달하는 일만 한다. */
export function createItineraryShareDelivery({ browser = globalThis } = {}) {
  return {
    async copyLink(url) {
      await browser.navigator.clipboard.writeText(url);
    },
  };
}

export const itineraryShareDelivery = createItineraryShareDelivery();
