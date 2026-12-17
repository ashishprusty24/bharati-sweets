import React, { useState, useMemo } from "react";
import {
  Card, Row, Col, Typography, Button, Space, Input, Tag,
  List, Avatar, Tooltip, message, Checkbox, Divider,
  Empty, Spin, DatePicker, Alert, Modal, Form, Select, Progress, Popconfirm
} from "antd";
import {
  WhatsAppOutlined, SendOutlined, TeamOutlined,
  SearchOutlined, PhoneOutlined, CheckSquareOutlined,
  CheckCircleOutlined, ClockCircleOutlined, PlusOutlined,
  DeleteOutlined, UserAddOutlined, ArrowRightOutlined
} from "@ant-design/icons";
import useFetch from "../../../hooks/useFetch";
import api from "../../../services/api";
import { PLATFORM_CONFIG, SEGMENT_CONFIG } from "../config";
import { platformSend, nameInitials, avatarColor, copyToClipboard } from "../helpers";
import "../MarketingPage.css";

const { Text, Paragraph } = Typography;
const { Option } = Select;

const personalizeText = (template = "", name = "") => {
  const cleanName = (name || "Customer").trim();
  return String(template).replace(/\{\{?\s*name\s*\}?\}/gi, cleanName);
};

const CustomerListTab = ({ onCampaignSent, whatsappApiConfigured = false }) => {
  const { data: rawCustomers, loading, refetch } = useFetch("/customers");
  const customers = rawCustomers ?? [];
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState([]);
  const [bulkMsg, setBulkMsg] = useState("");
  const [activeTemplate, setActiveTemplate] = useState(null);
  const [segmentFilter, setSegmentFilter] = useState("All");
  const [scheduleDate, setScheduleDate] = useState(null);
  const [sendingApi, setSendingApi] = useState(false);

  // Add manual customer modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addForm] = Form.useForm();
  const [savingContact, setSavingContact] = useState(false);

  // Guided WhatsApp Queue Modal (step-by-step send so popups are never blocked)
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueTargets, setQueueTargets] = useState([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [queueSentCount, setQueueSentCount] = useState(0);
  const [queueTemplateMsg, setQueueTemplateMsg] = useState("");
  const [queueTemplateId, setQueueTemplateId] = useState(null);

  // Templates for quick-fill (loaded from API ideally, kept minimal locally as fallback)
  const { data: rawTemplates } = useFetch("/marketing/templates", { silent: true });
  const templates = rawTemplates ?? [];

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return (customers || []).filter((c) => {
      const matchesSearch =
        c.customerName?.toLowerCase().includes(q) || c.phone?.includes(q);
      const matchesSegment =
        segmentFilter === "All" || c.segment === segmentFilter;
      return matchesSearch && matchesSegment;
    });
  }, [customers, search, segmentFilter]);

  // Segment counts
  const segmentCounts = useMemo(() => {
    const counts = { All: (customers || []).length };
    (customers || []).forEach((c) => {
      counts[c.segment] = (counts[c.segment] || 0) + 1;
    });
    return counts;
  }, [customers]);

  const toggleSelect = (phone) =>
    setSelected((prev) =>
      prev.includes(phone) ? prev.filter((p) => p !== phone) : [...prev, phone]
    );

  const selectAll = () => setSelected(filtered.map((c) => c.phone));
  const clearAll = () => setSelected([]);

  const handleAddContact = async (values) => {
    setSavingContact(true);
    try {
      await api.post("/customers", values);
      message.success("Customer contact added!");
      setAddModalOpen(false);
      addForm.resetFields();
      refetch();
      if (onCampaignSent) onCampaignSent();
    } catch (err) {
      message.error(err.message || "Failed to add contact");
    } finally {
      setSavingContact(false);
    }
  };

  const handleDeleteContact = async (manualId, e) => {
    e?.stopPropagation();
    try {
      await api.delete(`/customers/${manualId}`);
      message.success("Manual contact removed");
      refetch();
      if (onCampaignSent) onCampaignSent();
    } catch (err) {
      message.error("Failed to remove contact");
    }
  };

  const saveCampaignRecord = async (msg, targets, sentCount, deliveredCount, scheduled = null) => {
    try {
      const res = await api.post("/marketing/campaigns", {
        title: activeTemplate
          ? (templates.find((t) => (t._id || t.id) === activeTemplate)?.title || "WhatsApp Broadcast")
          : `WhatsApp Broadcast (${targets.length} customers)`,
        platform: "whatsapp",
        templateId: activeTemplate || null,
        message: msg,
        recipients: targets.map((t) => ({ phone: t.phone, customerName: t.customerName })),
        scheduledAt: scheduled ? scheduled.toISOString() : null,
        status: scheduled ? "scheduled" : "sent",
        analytics: { sent: sentCount, delivered: deliveredCount },
      });
      if (onCampaignSent) onCampaignSent();
      return res;
    } catch (err) {
      console.error("Failed to record campaign history:", err);
      return null;
    }
  };

  const sendBulkWhatsApp = async (templateContent) => {
    const msg = templateContent || bulkMsg;
    if (!msg.trim()) {
      message.warning("Please type a message first.");
      return;
    }
    const targets = customers.filter((c) => selected.includes(c.phone));
    if (!targets.length) {
      message.warning("Select at least one customer.");
      return;
    }

    if (scheduleDate) {
      await saveCampaignRecord(msg, targets, 0, 0, scheduleDate);
      message.success(
        `Campaign scheduled for ${targets.length} customer(s) on ${scheduleDate.format("DD MMM YYYY, hh:mm A")}!`
      );
      setBulkMsg("");
      setSelected([]);
      setScheduleDate(null);
      return;
    }

    // Option A: Automated WhatsApp Cloud API if configured
    if (whatsappApiConfigured) {
      setSendingApi(true);
      try {
        const res = await api.post("/marketing/campaigns", {
          title: activeTemplate
            ? (templates.find((t) => (t._id || t.id) === activeTemplate)?.title || "WhatsApp API Broadcast")
            : `WhatsApp Broadcast (${targets.length} customers)`,
          platform: "whatsapp",
          templateId: activeTemplate || null,
          message: msg,
          recipients: targets.map((t) => ({ phone: t.phone, customerName: t.customerName })),
          sendMode: "api",
        });
        if (onCampaignSent) onCampaignSent();
        const delivered = res?.analytics?.delivered ?? 0;
        if (delivered > 0) {
          message.success(`Sent via WhatsApp API: ${delivered}/${targets.length} delivered!`);
          setBulkMsg("");
          setSelected([]);
          return;
        }
        message.warning("WhatsApp API could not deliver—opening Guided Queue instead.");
      } catch (err) {
        message.warning("WhatsApp API error—switching to Guided Queue.");
      } finally {
        setSendingApi(false);
      }
    }

    // Option B: 1 customer -> open WhatsApp directly with personalized message
    if (targets.length === 1) {
      const c = targets[0];
      const text = personalizeText(msg, c.customerName);
      window.open(PLATFORM_CONFIG.whatsapp.getUrl(text, c.phone), "_blank");
      await saveCampaignRecord(msg, targets, 1, 1);
      message.success(`Opening WhatsApp for ${c.customerName}…`);
      setBulkMsg("");
      setSelected([]);
      return;
    }

    // Option C: Multiple customers -> open Guided WhatsApp Queue (never blocked by popup blockers)
    setQueueTargets(targets);
    setQueueIndex(0);
    setQueueSentCount(0);
    setQueueTemplateMsg(msg);
    setQueueTemplateId(activeTemplate);
    setQueueOpen(true);
  };

  const handleQueueOpenAndNext = () => {
    const current = queueTargets[queueIndex];
    if (!current) return;
    const personalized = personalizeText(queueTemplateMsg, current.customerName);
    window.open(PLATFORM_CONFIG.whatsapp.getUrl(personalized, current.phone), "_blank");
    const nextSent = queueSentCount + 1;
    setQueueSentCount(nextSent);
    if (queueIndex + 1 < queueTargets.length) {
      setQueueIndex(queueIndex + 1);
    } else {
      handleFinishQueue(nextSent);
    }
  };

  const handleQueueSkip = () => {
    if (queueIndex + 1 < queueTargets.length) {
      setQueueIndex(queueIndex + 1);
    } else {
      handleFinishQueue(queueSentCount);
    }
  };

  const handleFinishQueue = async (finalSent = queueSentCount) => {
    setQueueOpen(false);
    if (finalSent > 0) {
      try {
        await api.post("/marketing/campaigns", {
          title: queueTemplateId
            ? (templates.find((t) => (t._id || t.id) === queueTemplateId)?.title || "WhatsApp Broadcast")
            : `WhatsApp Broadcast (${finalSent} customers)`,
          platform: "whatsapp",
          templateId: queueTemplateId || null,
          message: queueTemplateMsg,
          recipients: queueTargets.slice(0, finalSent).map((t) => ({ phone: t.phone, customerName: t.customerName })),
          status: "sent",
          analytics: { sent: finalSent, delivered: finalSent },
        });
        if (onCampaignSent) onCampaignSent();
      } catch (err) {
        console.error("Failed to record queue campaign:", err);
      }
      message.success(`Recorded WhatsApp broadcast to ${finalSent} customer(s)!`);
    }
    setBulkMsg("");
    setSelected([]);
  };

  if (loading) {
    return (
      <div style={{ padding: 60, textAlign: "center" }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <Row gutter={[24, 24]}>
      <Col xs={24} lg={14}>
        <Card
          bordered={false}
          className="mkt-card"
          title={
            <div className="customer-header" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <Space>
                <TeamOutlined style={{ color: "#3b82f6" }} />
                <span className="mkt-card-title">Customer Contacts</span>
                <Tag className="tag-rounded" style={{ fontWeight: 600 }}>
                  {filtered.length} contacts
                </Tag>
              </Space>
              <Space style={{ flexWrap: "wrap" }}>
                {selected.length > 0 && (
                  <>
                    <Tag color="blue" className="tag-rounded" style={{ fontWeight: 600 }}>
                      {selected.length} selected
                    </Tag>
                    {/* Call first selected customer */}
                    {selected[0] && (
                      <Button
                        size="small"
                        icon={<PhoneOutlined />}
                        href={`tel:${selected[0]}`}
                        style={{ borderRadius: 8, borderColor: "#38bdf8", color: "#0284c7", fontWeight: 600 }}
                      >
                        Call First
                      </Button>
                    )}
                    <Button size="small" onClick={clearAll} style={{ borderRadius: 8 }}>
                      Clear
                    </Button>
                  </>
                )}
                <Button
                  size="small"
                  icon={<CheckSquareOutlined />}
                  onClick={selectAll}
                  style={{ borderRadius: 8 }}
                >
                  Select All
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<UserAddOutlined />}
                  onClick={() => setAddModalOpen(true)}
                  style={{ borderRadius: 8, background: "#4a151b", borderColor: "#4a151b" }}
                >
                  Add Contact
                </Button>
              </Space>
            </div>
          }
          extra={null}
        >
          {/* Search moved into body for mobile overflow handling */}
          <div style={{ marginBottom: 20 }}>
            <Input
              placeholder="Search name or phone…"
              prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: "100%", borderRadius: 10, height: 40 }}
              allowClear
            />
          </div>
          {/* Segment Filters */}
          <div className="segment-filters">
            {Object.entries(SEGMENT_CONFIG).map(([key, cfg]) => (
              <Button
                key={key}
                className="segment-filter-btn"
                type={segmentFilter === key ? "primary" : "default"}
                onClick={() => setSegmentFilter(key)}
                style={
                  segmentFilter === key
                    ? { background: cfg.color, borderColor: cfg.color }
                    : {}
                }
              >
                {cfg.label}
                {segmentCounts[key] ? ` (${segmentCounts[key]})` : " (0)"}
              </Button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <Empty description="No customers found" style={{ padding: 40 }} />
          ) : (
            <List
              dataSource={filtered}
              pagination={{ pageSize: 8, size: "small" }}
              renderItem={(customer) => {
                const isSelected = selected.includes(customer.phone);
                return (
                  <List.Item
                    onClick={() => toggleSelect(customer.phone)}
                    className={`customer-item ${isSelected ? "customer-item-selected" : "customer-item-unselected"}`}
                  >
                    <div className="customer-item-row">
                      <Checkbox
                        checked={isSelected}
                        onChange={() => toggleSelect(customer.phone)}
                        onClick={(e) => e.stopPropagation()}
                      />
                      <Avatar
                        style={{
                          background: avatarColor(customer.customerName),
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {nameInitials(customer.customerName)}
                      </Avatar>
                      <div className="customer-info">
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <Text strong className="customer-name">
                            {customer.customerName}
                          </Text>
                          {/* Customer Tags */}
                          {customer.tags?.map((tag) => (
                            <Tag
                              key={tag}
                              className="customer-segment-tag"
                              color={
                                tag === "VIP" ? "gold" :
                                tag === "Frequent Buyer" ? "blue" :
                                tag === "Wholesale" ? "purple" :
                                tag === "Inactive" ? "red" : "default"
                              }
                            >
                              {tag}
                            </Tag>
                          ))}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
                          <a
                            href={customer.phone ? `tel:${customer.phone}` : "#"}
                            className="customer-phone-link"
                            onClick={(e) => e.stopPropagation()}
                            title={`Click to call ${customer.customerName}`}
                          >
                            <PhoneOutlined style={{ marginRight: 4, color: "#0284c7" }} />
                            {customer.phone || "No phone"}
                          </a>
                          {customer.orderCount > 0 && (
                            <Text type="secondary" style={{ fontSize: 12 }}>
                              · {customer.orderCount} order{customer.orderCount > 1 ? "s" : ""}
                              {customer.totalSpent ? ` (₹${Number(customer.totalSpent).toLocaleString("en-IN")})` : ""}
                            </Text>
                          )}
                        </div>
                      </div>
                      <Space onClick={(e) => e.stopPropagation()} size="small">
                        {/* Call button */}
                        <Tooltip title={`Call ${customer.customerName} (${customer.phone || "No phone"})`}>
                          <Button
                            shape="circle"
                            icon={<PhoneOutlined />}
                            className="call-btn"
                            href={customer.phone ? `tel:${customer.phone}` : undefined}
                            disabled={!customer.phone}
                          />
                        </Tooltip>
                        {/* WhatsApp button */}
                        <Tooltip title={`WhatsApp ${customer.customerName}`}>
                          <Button
                            shape="circle"
                            icon={<WhatsAppOutlined />}
                            className="whatsapp-btn"
                            disabled={!customer.phone}
                            onClick={() => {
                              platformSend(
                                "whatsapp",
                                `Namaste ${customer.customerName}! 🙏\n\nThank you for choosing *Bharati Sweets*. We'd love to have you back! 🍬`,
                                customer.phone
                              );
                            }}
                          />
                        </Tooltip>
                        {customer.manualId && (
                          <Popconfirm
                            title="Delete manual contact?"
                            onConfirm={(e) => handleDeleteContact(customer.manualId, e)}
                          >
                            <Button shape="circle" size="small" danger icon={<DeleteOutlined />} />
                          </Popconfirm>
                        )}
                      </Space>
                    </div>
                  </List.Item>
                );
              }}
            />
          )}
        </Card>
      </Col>

      <Col xs={24} lg={10}>
        {/* Bulk WhatsApp */}
        <Card
          bordered={false}
          className="bulk-card"
          title={
            <Space>
              <SendOutlined style={{ color: "#25D366" }} />
              <span className="mkt-card-title">Bulk WhatsApp</span>
              {selected.length > 0 && (
                <Tag color="green" className="tag-rounded">
                  {selected.length} selected
                </Tag>
              )}
            </Space>
          }
        >
          <Paragraph type="secondary" style={{ marginBottom: 12, fontSize: 13 }}>
            {selected.length === 0
              ? "Select customers on the left, then write your message."
              : `Ready to message ${selected.length} customer${selected.length > 1 ? "s" : ""}.`}
          </Paragraph>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Use <Tag style={{ margin: 0 }}>{"{name}"}</Tag> to personalize
            </Text>
            <Button
              size="small"
              onClick={() => setBulkMsg((prev) => (prev ? `${prev} {name}` : "Namaste {name} ji! "))}
              style={{ borderRadius: 6, fontSize: 11 }}
            >
              + Insert {"{name}"}
            </Button>
          </div>

          <Input.TextArea
            rows={5}
            placeholder={"Write your WhatsApp message here...\n\nTip: Use {name} for customer name and *bold* for emphasis."}
            value={bulkMsg}
            onChange={(e) => setBulkMsg(e.target.value)}
            className="bulk-textarea"
          />

          {selected.length > 0 && bulkMsg.trim() && (
            <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "8px 12px", marginBottom: 12 }}>
              <Text type="secondary" style={{ fontSize: 10, fontWeight: 700, display: "block" }}>
                PREVIEW FOR {customers.find((c) => c.phone === selected[0])?.customerName?.toUpperCase() || "CUSTOMER"}:
              </Text>
              <Text style={{ fontSize: 12, color: "#166534", whiteSpace: "pre-wrap" }}>
                {personalizeText(bulkMsg, customers.find((c) => c.phone === selected[0])?.customerName)}
              </Text>
            </div>
          )}

          {/* Schedule option */}
          <div className="schedule-section" style={{ marginBottom: 14 }}>
            <Text className="schedule-label">
              <ClockCircleOutlined style={{ marginRight: 6 }} />
              Schedule for later (optional)
            </Text>
            <DatePicker
              showTime
              value={scheduleDate}
              onChange={setScheduleDate}
              placeholder="Send now (or pick date/time)"
              style={{ width: "100%", borderRadius: 12 }}
              format="DD MMM YYYY  hh:mm A"
            />
          </div>

          <Button
            block
            type="primary"
            size="large"
            loading={sendingApi}
            icon={scheduleDate ? <ClockCircleOutlined /> : <WhatsAppOutlined />}
            disabled={selected.length === 0 || !bulkMsg.trim()}
            className="bulk-send-btn"
            onClick={() => sendBulkWhatsApp(bulkMsg)}
          >
            {scheduleDate
              ? `Schedule for ${selected.length || 0} Customer${selected.length !== 1 ? "s" : ""}`
              : whatsappApiConfigured
              ? `Send via API to ${selected.length || 0} Customer${selected.length !== 1 ? "s" : ""}`
              : selected.length > 1
              ? `Start Guided Send (${selected.length} Customers)`
              : `Send to ${selected.length || 0} Customer${selected.length !== 1 ? "s" : ""}`}
          </Button>

          <Divider style={{ margin: "16px 0 12px" }}>or use a template</Divider>

          <Space direction="vertical" style={{ width: "100%", maxHeight: 260, overflowY: "auto" }} size={8}>
            {templates.map((t) => (
              <div
                key={t._id || t.id}
                onClick={() => {
                  setActiveTemplate(t._id || t.id);
                  setBulkMsg(t.content);
                }}
                className={`template-mini ${activeTemplate === (t._id || t.id) ? "template-mini-active" : "template-mini-inactive"}`}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <Text strong style={{ fontSize: 13, color: "#1e293b" }}>
                    {t.title}
                  </Text>
                  <Tag className="tag-sm">{t.category}</Tag>
                </div>
                <Text type="secondary" style={{ fontSize: 11 }}>
                  {t.content.slice(0, 60)}…
                </Text>
              </div>
            ))}
          </Space>
        </Card>

        {/* Tips */}
        <Card bordered={false} className="tips-card" bodyStyle={{ padding: 20 }}>
          <Text strong style={{ display: "block", marginBottom: 12, color: "#1e293b", fontSize: 16 }}>
            💡 Tips
          </Text>
          <Space direction="vertical" size={8}>
            {[
              "Best time to send: 7–9 PM",
              "Personalise with customer name",
              "Use *bold* for WhatsApp emphasis",
              "Avoid sending more than once a week",
              "Keep message under 500 characters",
            ].map((tip, i) => (
              <div key={i} className="tip-item">
                <CheckCircleOutlined className="tip-icon" />
                <Text className="tip-text">{tip}</Text>
              </div>
            ))}
          </Space>
        </Card>
      </Col>

      {/* Add Manual Contact Modal */}
      <Modal
        title="Add Walk-in / VIP Customer"
        open={addModalOpen}
        onCancel={() => setAddModalOpen(false)}
        footer={null}
        destroyOnClose
      >
        <Form form={addForm} layout="vertical" onFinish={handleAddContact} style={{ marginTop: 12 }}>
          <Form.Item name="customerName" label="Customer Name" rules={[{ required: true, message: "Enter name" }]}>
            <Input placeholder="e.g., Suresh Panda" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={14}>
              <Form.Item name="phone" label="10-Digit Phone" rules={[{ required: true, message: "Enter phone number" }]}>
                <Input placeholder="e.g., 9876543210" maxLength={13} />
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="segment" label="Segment" initialValue="Regular">
                <Select>
                  <Option value="Regular">Regular</Option>
                  <Option value="VIP">VIP</Option>
                  <Option value="Frequent">Frequent</Option>
                  <Option value="Wholesale">Wholesale</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="notes" label="Notes (Optional)">
            <Input placeholder="e.g., Prefers dry fruit sweets, Diwali bulk buyer" />
          </Form.Item>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={() => setAddModalOpen(false)}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={savingContact} style={{ background: "#4a151b", borderColor: "#4a151b" }}>
              Save Contact
            </Button>
          </div>
        </Form>
      </Modal>

      {/* Guided WhatsApp Queue Modal */}
      <Modal
        title={
          <Space>
            <WhatsAppOutlined style={{ color: "#25D366" }} />
            <span>Guided WhatsApp Send ({queueIndex + 1} / {queueTargets.length})</span>
          </Space>
        }
        open={queueOpen}
        onCancel={() => handleFinishQueue(queueSentCount)}
        footer={null}
        width={520}
        destroyOnClose
      >
        {queueTargets[queueIndex] && (
          <div style={{ marginTop: 8 }}>
            <Progress
              percent={Math.round((queueSentCount / Math.max(1, queueTargets.length)) * 100)}
              strokeColor="#25D366"
              style={{ marginBottom: 14 }}
            />
            <div style={{ background: "#f8fafc", padding: 14, borderRadius: 12, border: "1px solid #e2e8f0", marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <Text strong style={{ fontSize: 16 }}>{queueTargets[queueIndex].customerName}</Text>
                <Tag color="green">{queueTargets[queueIndex].phone}</Tag>
              </div>
              <div style={{ background: "#ffffff", padding: 10, borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 13, whiteSpace: "pre-wrap" }}>
                {personalizeText(queueTemplateMsg, queueTargets[queueIndex].customerName)}
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <Button onClick={() => handleFinishQueue(queueSentCount)}>
                Finish ({queueSentCount} Sent)
              </Button>
              <Space>
                <Button onClick={handleQueueSkip}>Skip</Button>
                <Button
                  type="primary"
                  icon={<ArrowRightOutlined />}
                  onClick={handleQueueOpenAndNext}
                  style={{ background: "#25D366", borderColor: "#25D366", fontWeight: 600 }}
                >
                  Open WhatsApp & Next
                </Button>
              </Space>
            </div>
          </div>
        )}
      </Modal>
    </Row>
  );
};

export default CustomerListTab;
