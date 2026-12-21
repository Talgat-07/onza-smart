import { Alert, Button, Card, QRCode, Space, Typography } from "antd";
import { useEffect } from "react";
import { useGetIssueOrdersQuery } from "../store/api/ordersApi";
import { isResetSessionResponse } from "../utils/sessionUtils";

const { Text, Title } = Typography;

function PaymentWorkspace({
  paymentGuid,
  paymentData,
  qrToken,
  onBack,
  onSessionReset,
}) {
  const {
    data: currentOrdersData,
    isLoading,
    error,
  } = useGetIssueOrdersQuery(qrToken || "", {
    skip: !qrToken,
    pollingInterval: 5000,
  });

  const orders = currentOrdersData?.orders ?? paymentData?.orders ?? [];
  const allPaid =
    orders.length > 0 && orders.every((order) => order?.is_paid === true);
  const qrImage = paymentData?.qr?.data?.qr_base64;
  const qrLink = paymentData?.qr?.data?.qrLink;
  const amount = paymentData?.summa ?? paymentData?.qr?.data?.amount;
  const currency = paymentData?.qr?.data?.currency;
  const sessionWasReset = isResetSessionResponse(currentOrdersData);
  console.log(currentOrdersData);

  useEffect(() => {
    if (allPaid || sessionWasReset) onSessionReset();
  }, [allPaid, sessionWasReset, onSessionReset]);

  return (
    <Card
      style={{
        maxWidth: "560px",
        margin: "0 auto",
        borderRadius: "24px",
        border: "none",
        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.08)",
      }}
      bodyStyle={{ padding: "32px" }}
    >
      <Space direction="vertical" size={20} align="center" style={{ width: "100%" }}>
        <Title level={3} style={{ margin: 0, textAlign: "center" }}>
          Оплата заказа
        </Title>
        <Text type="secondary" style={{ textAlign: "center" }}>
          Платёж: {paymentGuid}
        </Text>
        {amount != null && (
          <Text strong>
            К оплате: {new Intl.NumberFormat("ru-RU").format(amount)}{" "}
            {currency}
          </Text>
        )}
        {allPaid ? (
          <Alert
            showIcon
            type="success"
            message="Оплата получена. Все заказы оплачены."
            style={{ width: "100%", textAlign: "left" }}
          />
        ) : (
          <Alert
            showIcon
            type="warning"
            message="Есть неоплаченные заказы, оплатите, пожалуйста."
            description={
              isLoading
                ? "Проверяем статус оплаты..."
                : "Ожидаем подтверждение оплаты."
            }
            style={{ width: "100%", textAlign: "left" }}
          />
        )}
        {error && (
          <Alert
            showIcon
            type="error"
            message="Не удалось обновить статус оплаты"
            style={{ width: "100%", textAlign: "left" }}
          />
        )}
        {!allPaid && qrImage ? (
          <img
            src={qrImage}
            alt="QR-код для оплаты"
            style={{ width: 240, height: 240 }}
          />
        ) : !allPaid && qrLink ? (
          <QRCode value={qrLink} size={240} />
        ) : !allPaid ? (
          <Alert
            showIcon
            type="info"
            message="QR-код оплаты пока недоступен"
            description="Отсканируйте QR-код клиента ещё раз, чтобы запросить оплату."
            style={{ width: "100%", textAlign: "left" }}
          />
        ) : null}
        <Button onClick={onBack}>Вернуться к заказам</Button>
      </Space>
    </Card>
  );
}

export default PaymentWorkspace;
