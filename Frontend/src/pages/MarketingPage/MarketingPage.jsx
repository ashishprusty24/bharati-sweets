import React from "react";
import { Card, Row, Col, Typography, Space, Tabs, Statistic, Spin, Tag } from "antd";
import {
  SendOutlined, TeamOutlined, BarChartOutlined,
  RiseOutlined, MessageOutlined, AimOutlined, BellOutlined,
  CheckCircleOutlined, WhatsAppOutlined
} from "@ant-design/icons";
import useFetch from "../../hooks/useFetch";
import CustomerListTab from "./components/CustomerListTab";
import SocialAdsTab from "./components/SocialAdsTab";
import TemplatesTab from "./components/TemplatesTab";
import RemindersTab from "./components/RemindersTab";
import "./MarketingPage.css";

const { Title, Text } = Typography;

// ─────────────────────────────────────────────
// Stats Cards (API-driven)
// ─────────────────────────────────────────────
const STAT_ICONS = [
  { key: "messagesSent", title: "Messages Sent", suffix: "this month", icon: <SendOutlined />, color: "#25D366", bg: "#dcfce7" },
  { key: "totalContacts", title: "Customer Reach", suffix: "total contacts", icon: <TeamOutlined />, color: "#3b82f6", bg: "#dbeafe" },
  { key: "openRate", title: "Delivery Rate", suffix: "campaign delivery rate", icon: <BarChartOutlined />, color: "#f59e0b", bg: "#fef3c7", isPercent: true },
  { key: "newContacts", title: "New Contacts", suffix: "added this month", icon: <RiseOutlined />, color: "#8b5cf6", bg: "#ede9fe" },
];

const MarketingPage = () => {
  const { data: stats, loading: statsLoading, refetch: refetchStats } = useFetch("/marketing/stats", { silent: true });

  return (
    <div className="marketing-page">
      {/* Header */}
      <div className="page-header-container" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <Title level={2} style={{ margin: 0, fontWeight: 700 }}>
            Marketing Hub
          </Title>
          <Text type="secondary">
            Message and call customers, run local ads, and grow Bharati Sweets' digital presence.
          </Text>
        </div>
        <Tag
          icon={stats?.whatsappApiConfigured ? <CheckCircleOutlined /> : <WhatsAppOutlined />}
          color={stats?.whatsappApiConfigured ? "success" : "blue"}
          style={{ borderRadius: 10, padding: "4px 12px", fontWeight: 600, fontSize: 12 }}
        >
          {stats?.whatsappApiConfigured ? "WhatsApp Cloud API: Connected" : "WhatsApp Web Guided Mode"}
        </Tag>
      </div>

      {/* Stats Row */}
      <Row gutter={[24, 24]} style={{ marginBottom: 40 }}>
        {STAT_ICONS.map((s) => {
          const value = stats?.[s.key] ?? 0;
          return (
            <Col xs={24} sm={12} lg={6} key={s.key}>
              <Card bordered={false} className="stat-card" bodyStyle={{ padding: "24px" }}>
                <div className="stat-card-icon" style={{ background: s.bg, color: s.color }}>
                  {s.icon}
                </div>
                <Text className="stat-card-label">{s.title}</Text>
                {statsLoading ? (
                  <Spin size="small" />
                ) : s.isPercent ? (
                  <Title level={2} className="stat-card-value" style={{ margin: 0 }}>{value}%</Title>
                ) : (
                  <Statistic value={value} valueStyle={{ fontWeight: 800, fontSize: 28, color: "#1e293b", margin: 0 }} />
                )}
                <Text className="stat-card-suffix">{s.suffix}</Text>
              </Card>
            </Col>
          );
        })}
      </Row>

      {/* Tabs */}
      <Tabs
        defaultActiveKey="customers"
        size="large"
        style={{ fontWeight: 600 }}
        onChange={() => refetchStats && refetchStats()}
        items={[
          {
            key: "customers",
            label: <Space><TeamOutlined />Customers (WhatsApp & Call)</Space>,
            children: <CustomerListTab onCampaignSent={refetchStats} whatsappApiConfigured={Boolean(stats?.whatsappApiConfigured)} />,
          },
          {
            key: "reminders",
            label: <Space><BellOutlined />Smart Reminders</Space>,
            children: <RemindersTab />,
          },
          {
            key: "social-ads",
            label: <Space><AimOutlined />Local FB & Instagram Ads</Space>,
            children: <SocialAdsTab />,
          },
          {
            key: "templates",
            label: <Space><MessageOutlined />Templates & Broadcast</Space>,
            children: <TemplatesTab onCampaignSent={refetchStats} />,
          },
        ]}
      />
    </div>
  );
};

export default MarketingPage;
