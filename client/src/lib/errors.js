// Turns the API's validation details into { fieldName: message }.
export function fieldErrors(error) {
  const result = {};
  for (const { field, message } of error?.details ?? []) {
    result[field.replace(/^body\./, '')] ??= message;
  }
  return result;
}
