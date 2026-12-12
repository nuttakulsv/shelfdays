# Use ShelfDays in Google Sheets

The API returns JSON, so `IMPORTDATA` cannot directly turn it into rows. Use a small Apps Script custom function instead. You do not need a package or API key.

Check the dataset source before using a custom deployment. A cell result is general storage guidance, not a guarantee of safety.

1. Open a spreadsheet and choose **Extensions → Apps Script**.
2. Paste the code below. Set `BASE_URL` to your deployed ShelfDays origin, without a trailing slash.
3. Save the script. In the spreadsheet, enter `=SHELFDAYS("butter", "fridge", "purchase", "2026-12-01")`.
4. The function returns a header row and an answer row. Leave the neighboring cells empty. Use semicolons in formulas if your spreadsheet locale requires them.

```javascript
/**
 * Return storage guidance and recommended dates for one food.
 * @customfunction
 */
function SHELFDAYS(food, place, condition, from) {
  const BASE_URL = 'https://shelfdays.nuttakul-sv.workers.dev';
  const start = from instanceof Date
    ? Utilities.formatDate(from, Session.getScriptTimeZone(), 'yyyy-MM-dd')
    : String(from);
  const values = {
    food: String(food),
    place: String(place),
    from: start,
    tz: Session.getScriptTimeZone()
  };
  if (condition) values.condition = String(condition);
  const query = Object.keys(values).map(function (key) {
    return encodeURIComponent(key) + '=' + encodeURIComponent(values[key]);
  }).join('&');
  const response = UrlFetchApp.fetch(BASE_URL + '/v1/use-by?' + query, {
    muteHttpExceptions: true
  });
  const data = JSON.parse(response.getContentText());
  if (response.getResponseCode() !== 200) {
    throw new Error(data.error.message);
  }
  return [
    ['Food', 'Guidance', 'Earliest', 'Latest', 'Days remaining', 'Status', 'Source note'],
    [data.food.name, data.sentence, data.earliest || '', data.latest || '',
      data.days_remaining === null ? '' : data.days_remaining,
      data.status, data.source.name + ' · US · ' + data.disclaimer]
  ];
}
```

For a sheet with food in A2, place in B2, condition in C2 and start date in D2, use `=SHELFDAYS(A2, B2, C2, D2)`. Set the script time zone in Apps Script project settings. A date string such as `2026-12-01` avoids spreadsheet time-zone conversion.

Search `/v1/foods?q=butter` in your browser first if a name is ambiguous. Use the returned ID in the formula as text. The `unopened` condition counts from package date or preparation; `purchase` counts from purchase. Inspect `/v1/foods/{id}` for available conditions.

Sheets may cache custom function results. They are not guaranteed to refresh each day. For automatic daily refresh, build a separate scheduled script that writes results to cells, or use an explicit `today` parameter in an adapted function. Avoid one API call for every row in a large sheet; `/v1/pantry` accepts up to 100 items per request.

Values used by the function are sent to your API deployment through Google's request service. The application does not write them to a database or logs. Avoid sensitive data in request URLs. Google and the hosting provider apply their own infrastructure policies.
