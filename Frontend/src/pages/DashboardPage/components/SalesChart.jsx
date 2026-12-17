import React from "react";
import { Card, Typography, Select, Space, Tag, Row, Col, Empty } from "antd";
import { ArrowUpOutlined, ThunderboltOutlined, RiseOutlined, ShoppingOutlined } from "@ant-design/icons";
import ReactECharts from "echarts-for-react";
import useFetch from "../../../hooks/useFetch";

const { Title, Text } = Typography;
const { Option } = Select;

const SalesChart = ({ queryStr = "period=30d", period = "30d" }) => {
  const [compMode, setCompMode] = React.useState("prev_period");
  const { data: salesData, loading } = useFetch(`/dashboard/sales?${queryStr}&compMode=${compMode}`);

  const dates = (salesData || []).map(item => {
    if (!item.date) return "";
    if (item.date.length === 7) {
      // YYYY-MM
      const [year, month] = item.date.split("-");
      const d = new Date(Number(year), Number(month) - 1, 1);
      return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    }
    const d = new Date(item.date);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  });

  const currentValues = (salesData || []).map(item => Number(item.amount) || 0);
  const counterValues = (salesData || []).map(item => Number(item.counterSales) || 0);
  const eventValues = (salesData || []).map(item => Number(item.eventSales) || 0);
  const previousValues = compMode === "none" ? [] : (salesData || []).map(item => Number(item.prevAmount) || 0);

  const totalRev = currentValues.reduce((a, b) => a + b, 0);
  const totalCounterRev = counterValues.reduce((a, b) => a + b, 0);
  const totalEventRev = eventValues.reduce((a, b) => a + b, 0);
  const dailyAvg = Math.round(totalRev / Math.max(1, currentValues.length));
  const highestDayVal = Math.max(...currentValues, 0);

  const seriesData = [
    {
      name: "Total Revenue",
      type: "line",
      smooth: true,
      symbol: "none",
      lineStyle: { width: 3, color: "#8b5cf6" },
      areaStyle: {
        color: {
          type: "linear",
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [
            { offset: 0, color: "rgba(139, 92, 246, 0.25)" },
            { offset: 1, color: "rgba(139, 92, 246, 0.0)" },
          ],
        },
      },
      data: currentValues,
    },
    ...(salesData ? [
      {
        name: "Counter Sales",
        type: "line",
        smooth: true,
        symbol: "none",
        lineStyle: { width: 2, color: "#10b981" },
        data: counterValues,
      },
      {
        name: "Event Orders",
        type: "line",
        smooth: true,
        symbol: "none",
        lineStyle: { width: 2, color: "#3b82f6" },
        data: eventValues,
      },
    ] : []),
  ];

  if (compMode !== "none") {
    seriesData.push({
      name: compMode === "prev_year" ? "Previous Year" : "Previous Period",
      type: "line",
      smooth: true,
      symbol: "none",
      lineStyle: { width: 2, color: "#cbd5e1", type: "dashed" },
      data: previousValues,
    });
  }

  const legendNames = [
    "Total Revenue",
    ...(salesData ? ["Counter Sales", "Event Orders"] : []),
    ...(compMode === "none" ? [] : [compMode === "prev_year" ? "Previous Year" : "Previous Period"]),
  ];

  const option = {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      backgroundColor: "rgba(255, 255, 255, 0.95)",
      borderRadius: 12,
      padding: 10,
      shadowBlur: 10,
      shadowColor: "rgba(0,0,0,0.1)",
      textStyle: { color: "#1e293b" }
    },
    legend: {
      data: legendNames,
      bottom: 0,
      left: "center",
      type: "scroll",
      icon: "circle",
      textStyle: { color: "#64748b", fontSize: 11 }
    },
    grid: { left: "1%", right: "1%", bottom: "16%", containLabel: true, top: "8%" },
    xAxis: {
      type: "category",
      data: dates,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: "#94a3b8", fontSize: 11 },
    },
    yAxis: {
      type: "value",
      splitLine: { lineStyle: { color: "#f1f5f9", type: "dashed" } },
      axisLabel: { color: "#94a3b8", fontSize: 11, formatter: (v) => `₹${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}` },
    },
    series: seriesData,
  };

  return (
    <Card
      bordered={false}
      style={{ borderRadius: 20, boxShadow: "0 2px 12px rgba(0,0,0,0.03)", background: "#ffffff", border: "1px solid #f1f5f9" }}
      loading={loading}
      bodyStyle={{ padding: 20 }}
    >
      {/* Card Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12, flexWrap: "wrap", gap: 12 }}>
        <div>
          <Title level={4} style={{ margin: 0, fontWeight: 700, color: "#0f172a", fontSize: 18 }}>
            Revenue Performance
          </Title>
          <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Title level={3} style={{ margin: 0, fontWeight: 800, color: "#0f172a", fontSize: 22, whiteSpace: "nowrap" }}>
              ₹{totalRev.toLocaleString("en-IN")}
            </Title>
            <Tag color="purple" style={{ borderRadius: 12, fontWeight: 600, border: "none", background: "#f3e8ff", color: "#8b5cf6", fontSize: 11, whiteSpace: "nowrap" }}>
              <ArrowUpOutlined /> Total Revenue
            </Tag>
            <Tag style={{ borderRadius: 12, fontWeight: 600, border: "1px solid #a7f3d0", background: "#ecfdf5", color: "#059669", fontSize: 11, whiteSpace: "nowrap" }}>
              Counter: ₹{totalCounterRev.toLocaleString("en-IN")}
            </Tag>
            <Tag style={{ borderRadius: 12, fontWeight: 600, border: "1px solid #bfdbfe", background: "#eff6ff", color: "#2563eb", fontSize: 11, whiteSpace: "nowrap" }}>
              Event: ₹{totalEventRev.toLocaleString("en-IN")}
            </Tag>
          </div>
        </div>

        <Select value={compMode} onChange={setCompMode} style={{ width: 190, maxWidth: "100%" }} className="header-select-pill">
          <Option value="prev_period">Compare: Previous Period</Option>
          <Option value="prev_year">Compare: Previous Year</Option>
          <Option value="none">Compare: Off</Option>
        </Select>
      </div>

      {/* Chart */}
      {dates.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No sales data for this period" style={{ margin: "60px 0" }} />
      ) : (
        <ReactECharts option={option} style={{ height: 270, width: "100%" }} />
      )}

      {/* Micro-Stats Footer Bar */}
      <div style={{ background: "#f8fafc", borderRadius: 14, padding: "12px 16px", marginTop: 16, border: "1px solid #f1f5f9" }}>
        <Row gutter={[16, 12]}>
          <Col xs={12} sm={6}>
            <Space size={8}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "#f3e8ff", color: "#8b5cf6", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <ThunderboltOutlined style={{ fontSize: 15 }} />
              </div>
              <div>
                <Text type="secondary" style={{ fontSize: 11, display: "block" }}>Average Sales</Text>
                <Text strong style={{ fontSize: 13, color: "#0f172a" }}>₹{dailyAvg.toLocaleString("en-IN")}</Text>
              </div>
            </Space>
          </Col>

          <Col xs={12} sm={6}>
            <Space size={8}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "#d1fae5", color: "#10b981", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <RiseOutlined style={{ fontSize: 15 }} />
              </div>
              <div>
                <Text type="secondary" style={{ fontSize: 11, display: "block" }}>Peak Sales Point</Text>
                <Text strong style={{ fontSize: 13, color: "#0f172a" }}>₹{highestDayVal.toLocaleString("en-IN")}</Text>
              </div>
            </Space>
          </Col>

          <Col xs={12} sm={6}>
            <Space size={8}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "#d1fae5", color: "#059669", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <RiseOutlined style={{ fontSize: 15 }} />
              </div>
              <div>
                <Text type="secondary" style={{ fontSize: 11, display: "block" }}>Counter / Event Share</Text>
                <Text strong style={{ fontSize: 13, color: "#059669" }}>
                  {totalRev > 0
                    ? `${Math.round((totalCounterRev / totalRev) * 100)}% / ${Math.round((totalEventRev / totalRev) * 100)}%`
                    : "0% / 0%"}
                </Text>
              </div>
            </Space>
          </Col>

          <Col xs={12} sm={6}>
            <Space size={8}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "#e0e7ff", color: "#6366f1", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <ShoppingOutlined style={{ fontSize: 15 }} />
              </div>
              <div>
                <Text type="secondary" style={{ fontSize: 11, display: "block" }}>Data Points</Text>
                <Text strong style={{ fontSize: 13, color: "#0f172a" }}>{currentValues.length} Periods</Text>
              </div>
            </Space>
          </Col>
        </Row>
      </div>
    </Card>
  );
};

export default SalesChart;
