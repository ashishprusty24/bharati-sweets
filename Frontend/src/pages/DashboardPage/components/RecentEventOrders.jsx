import React from "react";
import { Card, Typography, Button, Tag, Avatar, Empty } from "antd";
import useFetch from "../../../hooks/useFetch";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";

const { Title, Text } = Typography;

const EVENT_ICONS = [
  { icon: "💒", bg: "#fce7f3" },
  { icon: "🏢", bg: "#e0e7ff" },
  { icon: "🎂", bg: "#ffedd5" },
  { icon: "🤝", bg: "#d1fae5" },
];

const RecentEventOrders = () => {
  const { data: fetchedOrders, loading } = useFetch("/dashboard/pending-orders");
  const navigate = useNavigate();

  const ordersList = (fetchedOrders || []).map((o, idx) => ({
    ...o,
    icon: EVENT_ICONS[idx % EVENT_ICONS.length].icon,
    bg: EVENT_ICONS[idx % EVENT_ICONS.length].bg,
  }));

  const renderStatusTag = (status) => {
    const s = (status || "").toLowerCase();
    if (s === "confirmed" || s === "preparing") {
      return <Tag color="success" bordered={false} style={{ borderRadius: 12, fontWeight: 600, fontSize: 10 }}>Confirmed</Tag>;
    }
    if (s === "upcoming" || s === "pending") {
      return <Tag color="processing" bordered={false} style={{ borderRadius: 12, fontWeight: 600, fontSize: 10 }}>Upcoming</Tag>;
    }
    return <Tag color="success" style={{ borderRadius: 12, fontWeight: 600, fontSize: 10, background: "transparent", borderColor: "#10b981", color: "#10b981" }}>Completed</Tag>;
  };

  return (
    <Card 
      bordered={false}
      style={{ borderRadius: 20, boxShadow: "0 2px 12px rgba(0,0,0,0.03)", background: "#ffffff", border: "1px solid #f1f5f9", height: "100%" }}
      loading={loading}
      bodyStyle={{ padding: 20 }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0, fontWeight: 700, color: "#0f172a", fontSize: 18 }}>
          Recent Event Orders
        </Title>
        <Button type="link" onClick={() => navigate("/event-orders")} style={{ color: "#8b5cf6", fontWeight: 600, padding: 0 }}>
          View All
        </Button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {ordersList.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No pending event orders"
            style={{ margin: "24px 0" }}
          />
        ) : ordersList.slice(0, 4).map((item) => (
          <div key={item._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
              <Avatar 
                size={38} 
                style={{ backgroundColor: item.bg || "#f8fafc", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
              >
                {item.icon || "📦"}
              </Avatar>
              <div style={{ minWidth: 0, overflow: "hidden" }}>
                <Text strong style={{ color: "#0f172a", fontSize: 13, display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {item.purpose}
                </Text>
                <Text type="secondary" style={{ fontSize: 11, whiteSpace: "nowrap" }}>
                  {dayjs(item.deliveryDate).format("MMM D, YYYY")} • {item.packets || 100} People
                </Text>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, whiteSpace: "nowrap" }}>
              <Text strong style={{ color: "#0f172a", fontSize: 13, whiteSpace: "nowrap" }}>
                ₹{(item.totalAmount || 0).toLocaleString("en-IN")}
              </Text>
              {renderStatusTag(item.orderStatus)}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

export default RecentEventOrders;
