import { Alert, Button, Card, Input, List, Popconfirm, Space, Tag, Typography } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useGetDeskRequestsQuery,
  useLazyGetIssueOrdersQuery,
  useResetSmartSessionMutation,
  useScanClientQrMutation,
} from "../store/api/ordersApi";
import { useSerialScanner } from "../hooks/useSerialScanner";
import ScannerControlCard from "./ScannerControlCard";

const { Text } = Typography;

const READY_STATUS = 29;

const AUDIO_FILES = {
  found: "/1.mpeg",
  ready: "/2.mpeg",
  notFound: "/3.mpeg",
};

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
  const audioRef = useRef({});

  useEffect(() => {
    Object.entries(AUDIO_FILES).forEach(([key, src]) => {
      const audio = new Audio(src);
      audio.preload = "auto";
      audioRef.current[key] = audio;
    });

    return () => {
      Object.values(audioRef.current).forEach((audio) => audio.pause());
    };
  }, []);

  const playVoice = useCallback((type) => {
    const audio = audioRef.current[type];
    if (!audio) return;

    audio.pause();
    audio.currentTime = 0;
    audio.play()?.catch((e) => console.warn("Не удалось воспроизвести аудио:", e));
  }, []);

  // Общая обработка токена: сканер, заявка клиента, ручной ввод
  const processToken = useCallback(
    async (value) => {
      const scannedToken = String(value || "").trim();
      if (!scannedToken) return;

      setToken(scannedToken);
      setResult(null);

      try {
        const data = await getOrders(scannedToken).unwrap();
        playVoice(data?.orders?.length ? "found" : "notFound");
      } catch (e) {
        console.error("GET ORDERS ERROR:", e);
      }
    },
    [getOrders, playVoice],
  );

  useEffect(() => {
    if (!lastScan || processedScanIdRef.current === lastScan.id) return;
    processedScanIdRef.current = lastScan.id;
    processToken(lastScan.value);
  }, [lastScan?.id, lastScan?.value, processToken]);

  useEffect(() => {
    if (deskToken) processToken(deskToken);
  }, [deskToken, processToken]);

  const handleManualSearch = () => {
    if (!isFetching) processToken(manualToken);
  };

  const handleReset = () => {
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

    try {
      const res = await issueByToken(token).unwrap();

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
        setBaudRate={setBaudRate}
        connectScanner={connectScanner}
        disconnectScanner={disconnectScanner}
        clearLog={clearLog}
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
                  <Space
                    align="start"
                    style={{ width: "100%", justifyContent: "space-between" }}
                  >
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