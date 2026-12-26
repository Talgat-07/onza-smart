import { Alert, Card, List, Space, Tag, Typography } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScanOutlined, InboxOutlined } from "@ant-design/icons";
import {
  useCreatePickupRequestMutation,
  useLazyGetIssueOrdersQuery,
  useRequestUnpaidPaymentMutation,
} from "../store/api/ordersApi";
import ScannerControlCard from "../components/ScannerControlCard";
import { useSerialScanner } from "../hooks/useSerialScanner";
import { isResetSessionResponse } from "../utils/sessionUtils";
import { playSound } from "../utils/audioPlayer";

import voice_1_1 from "../assets/voice/voice_1_1.mp3";
import voice_2_1 from "../assets/voice/voice_2_1.mp3";
import voice_3_1 from "../assets/voice/voice_3_1.mp3";

const { Text, Title } = Typography;

function ClientWorkspace({ onPayOrder, onPaymentGenerated }) {
  const {
    baudRate,
    isConnected,
    isConnecting,
    lastCode,
    setLastCode,
    setBaudRate,
    connectScanner,
    disconnectScanner,
    clearLog,
    emptyCodeValue,
  } = useSerialScanner();

  const [requestMessage, setRequestMessage] = useState("");
  const [requestFailed, setRequestFailed] = useState(false);
  const [paymentError, setPaymentError] = useState("");

  const [getIssueOrders, { data: issueOrdersData, isLoading, error }] =
    useLazyGetIssueOrdersQuery();
  const [sendRequest] = useCreatePickupRequestMutation();
  const [requestUnpaidPayment] = useRequestUnpaidPaymentMutation();

  const visibleOrders = issueOrdersData?.orders ?? [];
  const hasCode = Boolean(lastCode) && lastCode !== emptyCodeValue;

  // Защита от повторной обработки
  const lastProcessedCodeRef = useRef("");
  const isProcessingRef = useRef(false);

  const resetClientState = useCallback(() => {
    lastProcessedCodeRef.current = "";
    setRequestMessage("");
    setRequestFailed(false);
    setPaymentError("");
    onPaymentGenerated(null, null);
    clearLog();
  }, [clearLog, onPaymentGenerated]);

  const processCode = async (code) => {
    if (isProcessingRef.current) return;

    isProcessingRef.current = true;
    lastProcessedCodeRef.current = code;
    setRequestMessage("");
    setRequestFailed(false);
    setPaymentError("");
    onPaymentGenerated(null, null);
    // playSound(voice_1_1);

    try {
      const res = await sendRequest(code).unwrap();
      setRequestMessage(res.message);

      const result = await getIssueOrders(code).unwrap();
      if (isResetSessionResponse(result)) {
        resetClientState();
        return;
      }

      const orders = result?.orders ?? [];
      const hasReady = orders.some((o) => Number(o?.status) === 29);
      const hasUnpaid = orders.some((o) => o?.is_paid === false);

      if (hasUnpaid) {
        try {
          const payment = await requestUnpaidPayment({
            token: code,
            provider: "qr",
          }).unwrap();

          if (!payment?.payment_guid) {
            throw new Error("Ответ API оплаты не содержит ID платежа.");
          }
          if (!payment?.qr?.data?.qr_base64 && !payment?.qr?.data?.qrLink) {
            throw new Error("Ответ API оплаты не содержит QR-код.");
          }

          onPaymentGenerated(payment, code);
          onPayOrder(payment.payment_guid, payment, code);
          return; // голос об оплате прозвучит на экране оплаты
        } catch (err) {
          setPaymentError(
            err?.data?.message ||
              err?.message ||
              "Не удалось получить данные для оплаты.",
          );
        }
      }

      playSound(hasReady ? voice_1_1 : voice_3_1);
    } catch (e) {
      setRequestFailed(true);
      setRequestMessage(e?.data?.message || "Ошибка обработки запроса");
      playSound(voice_3_1);
    } finally {
      isProcessingRef.current = false;
    }
  };

  // Обработка нового кода с задержкой
  useEffect(() => {
    if (!hasCode || lastProcessedCodeRef.current === lastCode) return;

    const timer = setTimeout(() => processCode(lastCode), 1500);
    return () => clearTimeout(timer);
  }, [lastCode]);

  // Обновление списка заказов каждые 5 секунд
  useEffect(() => {
    if (!hasCode) return;

    const timer = setInterval(async () => {
      if (isProcessingRef.current) return;

      const response = await getIssueOrders(lastCode);
      if (isResetSessionResponse(response.data)) resetClientState();
    }, 5000);

    return () => clearInterval(timer);
  }, [hasCode, lastCode, getIssueOrders, resetClientState]);

  return (
    <div style={{ maxWidth: "768px", margin: "0 auto", padding: "24px 16px" }}>
      <Space direction="vertical" size={24} style={{ width: "100%" }}>
        {!isConnected && (
          <div
            style={{
              background: "#fff",
              borderRadius: "20px",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.04)",
              overflow: "hidden",
            }}
          >
            <ScannerControlCard
              isConnected={isConnected}
              isConnecting={isConnecting}
              baudRate={baudRate}
              onBaudRateChange={setBaudRate}
              onConnect={connectScanner}
              onDisconnect={disconnectScanner}
              onClear={clearLog}
            />
          </div>
        )}

        <Card
          style={{
            background: "linear-gradient(145deg, #ffffff 0%, #f4f7fc 100%)",
            borderRadius: "24px",
            border: "1px solid #eef2f8",
            textAlign: "center",
            padding: "48px 24px",
            boxShadow: "0 12px 32px rgba(22, 119, 255, 0.05)",
          }}
        >
          <Space direction="vertical" size={24}>
            <div
              style={{
                background: "linear-gradient(135deg, #1677ff 0%, #4096ff 100%)",
                borderRadius: "50%",
                width: "96px",
                height: "96px",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                margin: "0 auto",
                boxShadow: "0 8px 20px rgba(22, 119, 255, 0.25)",
              }}
            >
              <ScanOutlined style={{ fontSize: "48px", color: "#ffffff" }} />
            </div>
            <div>
              <Title level={2} style={{ margin: "0 0 12px 0", color: "#1f2937", fontWeight: 700 }}>
                Добро пожаловать
              </Title>
              <Text type="secondary" style={{ fontSize: "16px", lineHeight: "1.6" }}>
                Поднесите QR-код к сканеру, чтобы система <br />
                нашла ваши заказы и подготовила их к выдаче.
              </Text>
            </div>
          </Space>
        </Card>

        {/* Ручной ввод для теста, перед релизом можно убрать */}

        {requestMessage && (
          <Alert
            showIcon
            type={requestFailed ? "error" : "success"}
            message={requestMessage}
            style={{ borderRadius: "16px", border: "none", padding: "16px 20px" }}
          />
        )}

        {paymentError && (
          <Alert showIcon type="error" message={paymentError} style={{ borderRadius: "16px" }} />
        )}

        <Card
          style={{ borderRadius: "24px", border: "none", boxShadow: "0 8px 24px rgba(0, 0, 0, 0.04)" }}
          bodyStyle={{ padding: "32px" }}
        >
          <div style={{ marginBottom: "24px", display: "flex", alignItems: "center" }}>
            <InboxOutlined style={{ fontSize: "28px", color: "#1677ff", marginRight: "12px" }} />
            <Title level={3} style={{ margin: 0, color: "#1f2937", fontWeight: 700 }}>
              Ваши заказы (всего заказов {visibleOrders.length})
            </Title>
          </div>

          {error && (
            <Alert
              showIcon
              type="error"
              message="Ошибка загрузки заказов"
              style={{ borderRadius: "12px", marginBottom: "20px" }}
            />
          )}

          {!error && !visibleOrders.length && !isLoading && (
            <div style={{ textAlign: "center", padding: "40px 0", background: "#f8fafc", borderRadius: "16px" }}>
              <Text type="secondary" style={{ fontSize: "16px" }}>
                Нет заказов к выдаче
              </Text>
            </div>
          )}

          <List
            loading={isLoading}
            dataSource={visibleOrders}
            locale={{ emptyText: <div /> }}
            renderItem={(order) => {
              const isReady = Number(order.status) === 29;
              const paidColor =
                order.is_paid === true ? "green" : order.is_paid === false ? "red" : "default";
              const paidText =
                order.payment_status_text ||
                (order.is_paid === true
                  ? "Оплачен"
                  : order.is_paid === false
                    ? "Не оплачен"
                    : "Статус оплаты неизвестен");

              return (
                <List.Item style={{ padding: 0, border: "none", marginBottom: "16px" }}>
                  <div
                    style={{
                      width: "100%",
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "16px",
                      padding: "20px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: "12px",
                    }}
                  >
                    <Text style={{ fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>
                      {order.tracking_number}
                    </Text>
                    <div style={{ textAlign: "right" }}>
                      <Tag
                        color={isReady ? "success" : "default"}
                        style={{
                          padding: "6px 14px",
                          borderRadius: "20px",
                          fontSize: "14px",
                          fontWeight: 600,
                          margin: "0 0 8px 0",
                          border: "none",
                        }}
                      >
                        {isReady ? "Готов к выдаче" : "Ожидает подготовки"}
                      </Tag>
                      <br />
                      <Tag
                        color={paidColor}
                        style={{
                          padding: "4px 12px",
                          borderRadius: "20px",
                          fontSize: "13px",
                          fontWeight: 600,
                          margin: "0 0 8px 0",
                        }}
                      >
                        {paidText}
                      </Tag>
                      <br />
                      <Text type="secondary" style={{ fontSize: "13px" }}>
                        {new Date(order.created_date).toLocaleString("ru-RU", {
                          day: "2-digit",
                          month: "long",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    </div>
                  </div>
                </List.Item>
              );
            }}
          />
        </Card>
      </Space>
    </div>
  );
}

export default ClientWorkspace;