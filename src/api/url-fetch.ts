export type URLFetch = {
  requests: GoogleAppsScript.URL_Fetch.URLFetchRequest[];
  handler: (
    responses: GoogleAppsScript.URL_Fetch.HTTPResponse[]
  ) => string | null;
};

export function joinURLFetch(
  urlFetch1: URLFetch,
  urlFetch2: URLFetch,
  join: (result1: string | null, result2: string | null) => string | null
): URLFetch {
  return {
    requests: [...urlFetch1.requests, ...urlFetch2.requests],
    handler: (responses: GoogleAppsScript.URL_Fetch.HTTPResponse[]) => {
      return join(
        urlFetch1.handler(responses.slice(0, urlFetch1.requests.length)),
        urlFetch2.handler(responses.slice(urlFetch1.requests.length))
      );
    },
  };
}

export function executeURLFetch(urlFetch: URLFetch): string | null {
  const responses = UrlFetchApp.fetchAll(urlFetch.requests);
  return urlFetch.handler(responses);
}
