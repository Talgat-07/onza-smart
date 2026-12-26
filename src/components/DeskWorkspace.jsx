import { Alert, Button, Card, Input, List, Popconfirm, Space, Tag, Typography } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useGetDeskRequestsQuery,
  useLazyGetIssueOrdersQuery,
  useResetSmartSessionMutation,
  useScanClientQrMutation,
} from "../store/api/ordersApi";
import { useSerialScanner } from "../hooks/useSerialScanner";
import { playSound, stopSounds } from "../utils/audioPlayer";
import ScannerControlCard from "./ScannerControlCard";

const { Text } = Typography;

const READY_STATUS = 29;
// Один и тот же токен от сканера и из заявки за это время обрабатываем один раз
const DUPLICATE_WINDOW_MS = 3000;

const AUDIO_FILES = {
  ready: "/2.mpeg",
  notFound: "/3.mpeg",
};

// На кассе важен последний результат, поэтому прошлый голос обрываем
function playVoice(type) {
  stopSounds();
  playSound(AUDIO_FILES[type]);
}

function DeskWorkspace() {
  const {
    baudRate,
    isConnected,
    isConnecting,
    scanHistory,
    errorText,
    setBaudRate,
    connectScanner,
    disconnectScanner,
    clearLog,
  } = useSerialScanner();

  const [token, setToken] = useState("");
  const [manualToken, setManualToken] = useState("");
  const [result, setResult] = useState(null);

  const [getOrders, { currentData, isFetching, error }] = useLazyGetIssueOrdersQuery();
  const [issueByToken, { isLoading: isIssuing }] = useScanClientQrMutation();
  const [resetSmartSession, { isLoading: isResetting }] = useResetSmartSessionMutation();

  // Заявки клиентов с сервера, проверяем каждые 3 секунды
  const { data: deskRequestsData } = useGetDeskRequestsQuery(undefined, {
    pollingInterval: 3000,
  });

  const lastScan = scanHistory?.[0];
  const deskToken = deskRequestsData?.result?.qr_token;
  const processedScanIdRef = useRef(null);
  const requestIdRef = useRef(0);
  const lastAutoRef = useRef({ token: "", time: 0 });

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      stopSounds();
    };
  }, []);

  // Общая обработка токена: сканер, заявка клиента, ручной ввод
  const processToken = useCallback(
    async (value) => {
      const scannedToken = String(value || "").trim();
      if (!scannedToken) return;

      const requestId = ++requestIdRef.current;
      stopSounds();
      setToken(scannedToken);
      setResult(null);

      try {
        const data = await getOrders(scannedToken).unwrap();
        // Пока ждали ответ, пришёл другой токен или нажали сброс
        if (requestId !== requestIdRef.current) return;
        playVoice(data?.orders?.length ? "found" : "notFound");
      } catch (e) {
        console.error("GET ORDERS ERROR:", e);
      }
    },
    [getOrders],
  );

  const processAutoToken = useCallback(
    (value) => {
      const next = String(value || "").trim();
      const last = lastAutoRef.current;
      const now = Date.now();
      if (next === last.token && now - last.time < DUPLICATE_WINDOW_MS) return;

      lastAutoRef.current = { token: next, time: now };
      processToken(next);
    },
    [processToken],
  );

  useEffect(() => {
    if (!lastScan || processedScanIdRef.current === lastScan.id) return;
    processedScanIdRef.current = lastScan.id;
    processAutoToken(lastScan.value);
  }, [lastScan?.id, lastScan?.value, processAutoToken]);

  useEffect(() => {
    if (deskToken) processAutoToken(deskToken);
  }, [deskToken, processAutoToken]);

  const handleManualSearch = () => {
    if (!isFetching) processToken(manualToken);
  };

  const handleReset = () => {
    requestIdRef.current += 1;
    lastAutoRef.current = { token: "", time: 0 };
    stopSounds();
    setToken("");
    setManualToken("");
    setResult(null);
    clearLog();
  };

  const handleResetSession = async () => {
    try {
      await resetSmartSession().unwrap();
      handleReset();
    } catch (e) {
      setResult({
        type: "error",
        text: e?.data?.message || "Не удалось сбросить сессию.",
      });
    }
  };

  const handleIssue = async () => {
    if (!token || isIssuing) return;

    const requestId = requestIdRef.current;

    try {
      const res = await issueByToken(token).unwrap();
      // Уже открыт другой клиент: старый результат не показываем
      if (requestId !== requestIdRef.current) return;

      if (!res?.success) {
        setResult({
          type: "error",
          text: `${res?.message || "Ошибка выдачи заказа"}. Сгенерируйте новый токен.`,
        });
        return;
      }

      setResult({ type: "success", text: res.message || "Заказ успешно выдан" });
      playVoice("ready");
    } catch (e) {
      console.error("ISSUE ERROR:", e);
      if (requestId !== requestIdRef.current) return;
      setResult({
        type: "error",
        text: `${e?.data?.message || e?.error || "Ошибка выдачи заказа"}. Сгенерируйте новый токен.`,
      });
      return;
    }

    // Обновляем список отдельно, чтобы ошибка здесь не выглядела как ошибка выдачи
    getOrders(token);
  };

  const orders = token ? currentData?.orders ?? [] : [];
  const client = token ? currentData?.user : null;
  const readyCount = orders.filter((order) => Number(order?.status) === READY_STATUS).length;

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <ScannerControlCard
        baudRate={baudRate}
        isConnected={isConnected}
        isConnecting={isConnecting}
        errorText={errorText}
        onBaudRateChange={setBaudRate}
        onConnect={connectScanner}
        onDisconnect={disconnectScanner}
        onClear={clearLog}
      />

      <Popconfirm
        title="Сбросить текущую сессию?"
        description="Текущая сессия Smart Pickup будет сброшена."
        okText="Сбросить"
        cancelText="Отмена"
        onConfirm={handleResetSession}
      >
        <Button danger loading={isResetting}>
          Сбросить сессию
        </Button>
      </Popconfirm>

      <Card title="Тестовый ввод токена">
        <Space.Compact style={{ width: "100%" }}>
          <Input
            value={manualToken}
            onChange={(event) => setManualToken(event.target.value)}
            onPressEnter={handleManualSearch}
            placeholder="Введите token клиента"
            allowClear
            disabled={isFetching}
          />
          <Button type="primary" loading={isFetching} onClick={handleManualSearch}>
            Проверить
          </Button>
        </Space.Compact>
      </Card>

      <Card
        title="Заказы клиента"
        extra={token ? <Button onClick={handleReset}>Сбросить</Button> : null}
      >
        {!token && (
          <Alert
            type="info"
            showIcon
            message="Отсканируйте QR-код клиента или введите token вручную"
          />
        )}

        {token && (
          <>
            {client && (
              <Space direction="vertical" size={2} style={{ marginBottom: 16 }}>
                <Text strong>Код клиента: {client.client_code}</Text>
                <Text>
                  {client.last_name} {client.first_name}
                </Text>
              </Space>
            )}

            {error && (
              <Alert
                showIcon
                type="error"
                message={error?.data?.message || error?.error || "Ошибка загрузки заказов"}
              />
            )}

            <List
              loading={isFetching}
              dataSource={orders}
              locale={{ emptyText: "Заказы не найдены" }}
              renderItem={(item) => (
                <List.Item>
                  <Space align="start" style={{ width: "100%", justifyContent: "space-between" }}>
                    <Space direction="vertical" size={2}>
                      <Text strong>{item.tracking_number}</Text>
                      <Text type="secondary">
                        {item.created_date
                          ? new Date(item.created_date).toLocaleString("ru-RU")
                          : ""}
                      </Text>
                    </Space>

                    {Number(item.status) === READY_STATUS ? (
                      <Tag color="success">Готов к выдаче</Tag>
                    ) : (
                      <Tag>Статус: {item.status}</Tag>
                    )}
                  </Space>
                </List.Item>
              )}
            />
          </>
        )}
      </Card>

      {token && (
        <Button
          type="primary"
          size="large"
          block
          loading={isIssuing}
          disabled={!readyCount || isFetching || !!error}
          onClick={handleIssue}
        >
          Выдать{readyCount ? ` (${readyCount})` : ""}
        </Button>
      )}

      {result && <Alert showIcon type={result.type} message={result.text} />}
    </Space>
  );
}

export default DeskWorkspace;