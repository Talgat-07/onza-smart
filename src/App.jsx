import {
  Button,
  ConfigProvider,
  Layout,
  Space,
  Typography,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import "./App.css";
import { useDispatch, useSelector } from "react-redux";
import ClientWorkspace from "./components/ClientWorkspace";
import DeskWorkspace from "./components/DeskWorkspace";
import LoginForm from "./components/LoginForm";
import PaymentWorkspace from "./components/PaymentWorkspace";
import { logout } from "./store/slices/authSlice";

const { Header, Content } = Layout;
const { Title, Text } = Typography;

function App() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const isAuthenticated = useSelector((state) => Boolean(state.auth.token));
  const isDesk = user?.role === "desk";
  const [pathname, setPathname] = useState(window.location.pathname);
  const [paymentData, setPaymentData] = useState(null);
  const [paymentToken, setPaymentToken] = useState(null);

  useEffect(() => {
    const handlePopState = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = (path, state = {}) => {
    window.history.pushState(state, "", path);
    setPathname(window.location.pathname);
  };

  const resetClientView = useCallback(() => {
    setPaymentData(null);
    setPaymentToken(null);
    window.history.pushState({}, "", "/");
    setPathname("/");
  }, []);

  const handlePaymentGenerated = useCallback((data, token) => {
    setPaymentData(data);
    setPaymentToken(token);
  }, []);

  const onLogout = () => {
    dispatch(logout());
  };
  const paymentRoute = !isDesk && pathname.match(/^\/payment\/([^/]+)\/?$/);

  return (
    <ConfigProvider
      theme={{
        token: {
          borderRadius: 12,
          colorPrimary: "#1677ff",
        },
      }}
    >
      {isAuthenticated ? (
        <Layout className={`app-layout ${isDesk ? "" : "client-layout"}`}>
          {isDesk ? (
            <Header className="app-header">
              <div>
                <Title level={3} className="app-title">
                  Smart Pickup Console
                </Title>
                <Text className="app-subtitle">
                  QR-получение посылок с разделением ролей клиент/выдача
                </Text>
              </div>
              <Space>
                <Text className="app-user-text">Роль: Выдача | {user?.name ?? "User"}</Text>
                <Button onClick={onLogout}>Выйти</Button>
              </Space>
            </Header>
          ) : null}

          <Content className={`app-content ${isDesk ? "" : "client-content"}`}>
            {isDesk ? (
              <DeskWorkspace user={user} />
            ) : (
              <>
                <div hidden={Boolean(paymentRoute)}>
                  <ClientWorkspace
                    user={user}
                    onPaymentGenerated={handlePaymentGenerated}
                    onPayOrder={(guid, data, token) => {
                      navigate(`/payment/${encodeURIComponent(guid)}`, {
                        paymentData: data ?? paymentData,
                        qrToken: token ?? paymentToken,
                      });
                    }}
                  />
                </div>
                {paymentRoute && (
                  <PaymentWorkspace
                    paymentGuid={paymentRoute[1]}
                    paymentData={
                      window.history.state?.paymentData ?? paymentData
                    }
                    qrToken={window.history.state?.qrToken ?? paymentToken}
                    onBack={() => navigate("/")}
                    onSessionReset={resetClientView}
                  />
                )}
              </>
            )}
          </Content>
        </Layout>
      ) : (
        <LoginForm />
      )}
    </ConfigProvider>
  );
}

export default App;
