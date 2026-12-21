export function isResetSessionResponse(response) {
  return (
    response?.success === false &&
    Array.isArray(response.orders) &&
    response.orders.length === 0 &&
    response.message === "QR-код уже использован"
  );
}
