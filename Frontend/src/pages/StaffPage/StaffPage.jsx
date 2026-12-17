import React, { useState, useEffect, useMemo } from "react";
import {
  Card, Row, Col, Table, Button, Input, InputNumber, Select, DatePicker,
  Modal, Form, message, Typography, Space, Tag, Popconfirm, Empty, Statistic
} from "antd";
import {
  PlusOutlined, EditOutlined, DeleteOutlined, TeamOutlined,
  DollarOutlined, SearchOutlined, PhoneOutlined
} from "@ant-design/icons";
import dayjs from "dayjs";
import api from "../../services/api";

const { Title, Text } = Typography;
const { Option } = Select;

const StaffPage = () => {
  const [staffList, setStaffList] = useState([]);
  const [salaryHistory, setSalaryHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [staffForm] = Form.useForm();

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payingStaff, setPayingStaff] = useState(null);
  const [payForm] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [staffRes, expRes] = await Promise.all([
        api.get("/staff/list"),
        api.get("/home-expenses?category=staff_salary"),
      ]);
      setStaffList(staffRes || []);
      setSalaryHistory(expRes || []);
    } catch (err) {
      message.error("Failed to fetch staff data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filteredStaff = useMemo(() => {
    if (!searchText.trim()) return staffList;
    const q = searchText.toLowerCase();
    return staffList.filter(
      (s) =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.position || "").toLowerCase().includes(q) ||
        (s.contact || "").toLowerCase().includes(q)
    );
  }, [staffList, searchText]);

  const totalMonthlyPayroll = useMemo(
    () => staffList.reduce((s, m) => s + (Number(m.salary) || 0), 0),
    [staffList]
  );

  const paidThisMonthByStaff = useMemo(() => {
    const curMonth = dayjs().format("YYYY-MM");
    const map = {};
    salaryHistory.forEach((exp) => {
      if (dayjs(exp.date).format("YYYY-MM") === curMonth) {
        const sid = exp.staffId?._id || exp.staffId;
        if (sid) map[sid] = (map[sid] || 0) + (Number(exp.amount) || 0);
      }
    });
    return map;
  }, [salaryHistory]);

  const totalSalaryPaidThisMonth = useMemo(() => {
    const curMonth = dayjs().format("YYYY-MM");
    return salaryHistory
      .filter((e) => dayjs(e.date).format("YYYY-MM") === curMonth)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
  }, [salaryHistory]);

  const handleSaveStaff = async () => {
    if (submitting) return;
    try {
      const values = await staffForm.validateFields();
      setSubmitting(true);
      if (editingStaff) {
        await api.put(`/staff/${editingStaff._id}`, values);
        message.success("Staff member updated");
      } else {
        await api.post("/staff/create", values);
        message.success("Staff member added");
      }
      setStaffModalOpen(false);
      setEditingStaff(null);
      staffForm.resetFields();
      fetchData();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.message || "Failed to save staff member");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteStaff = async (id) => {
    try {
      await api.delete(`/staff/${id}`);
      message.success("Staff member removed");
      fetchData();
    } catch (err) {
      message.error("Failed to remove staff member");
    }
  };

  const openPayModal = (staff) => {
    setPayingStaff(staff);
    payForm.resetFields();
    payForm.setFieldsValue({
      amount: staff.salary || 0,
      date: dayjs(),
      paymentSource: "home_cash",
      notes: `${dayjs().format("MMMM YYYY")} salary`,
    });
    setPayModalOpen(true);
  };

  const handlePaySalary = async () => {
    if (submitting || !payingStaff) return;
    try {
      const values = await payForm.validateFields();
      setSubmitting(true);
      await api.post("/home-expenses", {
        description: `Staff Salary: ${payingStaff.name}`,
        amount: Number(values.amount) || 0,
        category: "staff_salary",
        paymentSource: values.paymentSource || "home_cash",
        staffId: payingStaff._id,
        date: values.date.format("YYYY-MM-DD"),
        notes: values.notes || "",
      });
      message.success(`Salary recorded for ${payingStaff.name}`);
      setPayModalOpen(false);
      setPayingStaff(null);
      fetchData();
    } catch (err) {
      if (err.errorFields) return;
      message.error(err.message || "Failed to record salary payment");
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    {
      title: "Staff Name",
      dataIndex: "name",
      render: (name, record) => (
        <div>
          <Text strong style={{ fontSize: 14, color: "#0f172a", display: "block" }}>{name}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            <PhoneOutlined style={{ marginRight: 4 }} />{record.contact}
          </Text>
        </div>
      ),
    },
    {
      title: "Role / Position",
      dataIndex: "position",
      render: (pos) => <Tag color="blue" style={{ borderRadius: 6, fontWeight: 600 }}>{pos}</Tag>,
    },
    {
      title: "Monthly Salary",
      dataIndex: "salary",
      align: "right",
      render: (amt) => <Text strong>₹{Number(amt || 0).toLocaleString("en-IN")}</Text>,
      sorter: (a, b) => (a.salary || 0) - (b.salary || 0),
    },
    {
      title: `Paid (${dayjs().format("MMM")})`,
      key: "paidThisMonth",
      align: "right",
      render: (_, record) => {
        const paid = paidThisMonthByStaff[record._id] || 0;
        return (
          <Text strong style={{ color: paid > 0 ? "#10b981" : "#94a3b8" }}>
            ₹{paid.toLocaleString("en-IN")}
          </Text>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 210,
      render: (_, record) => (
        <Space size={6}>
          <Button
            size="small"
            type="primary"
            icon={<DollarOutlined />}
            onClick={() => openPayModal(record)}
            style={{ background: "#10b981", borderColor: "#10b981", borderRadius: 6, fontWeight: 600 }}
          >
            Pay Salary
          </Button>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => {
              setEditingStaff(record);
              staffForm.setFieldsValue(record);
              setStaffModalOpen(true);
            }}
          />
          <Popconfirm title="Remove this staff member?" onConfirm={() => handleDeleteStaff(record._id)} okButtonProps={{ danger: true }}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: "0 4px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
        <div>
          <Title level={2} style={{ margin: 0, fontWeight: 700, fontSize: "1.5rem" }}>
            <TeamOutlined style={{ marginRight: 10, color: "#3b82f6" }} />
            Staff & Payroll
          </Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Manage staff members and record monthly salary payments (synced to Staff Salary in Expenses).
          </Text>
        </div>
        <Button
          type="primary"
          size="large"
          icon={<PlusOutlined />}
          onClick={() => {
            setEditingStaff(null);
            staffForm.resetFields();
            setStaffModalOpen(true);
          }}
          style={{ borderRadius: 10, height: 42, fontWeight: 700, background: "#4a151b", borderColor: "#4a151b" }}
        >
          Add Staff
        </Button>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={8}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #3b82f6" }}>
            <Statistic title="Total Staff" value={staffList.length} valueStyle={{ fontWeight: 700, color: "#3b82f6" }} />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #8b5cf6" }}>
            <Statistic title="Monthly Base Payroll" value={totalMonthlyPayroll} prefix="₹" valueStyle={{ fontWeight: 700, color: "#8b5cf6" }} />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false} style={{ borderRadius: 16, borderLeft: "4px solid #10b981" }}>
            <Statistic title={`Total Salary Paid (${dayjs().format("MMM YYYY")})`} value={totalSalaryPaidThisMonth} prefix="₹" valueStyle={{ fontWeight: 700, color: "#10b981" }} />
          </Card>
        </Col>
      </Row>

      <Card bordered={false} style={{ borderRadius: 18, marginBottom: 20 }}>
        <div style={{ marginBottom: 14 }}>
          <Input
            placeholder="Search staff by name, role, or phone..."
            prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            allowClear
            style={{ maxWidth: 360, borderRadius: 10, height: 38 }}
          />
        </div>
        <div className="responsive-table-container">
          <Table
            dataSource={filteredStaff}
            columns={columns}
            rowKey="_id"
            loading={loading}
            scroll={{ x: 700 }}
            pagination={{ pageSize: 10 }}
            locale={{ emptyText: <Empty description="No staff members added yet" /> }}
          />
        </div>
      </Card>

      <Card
        bordered={false}
        style={{ borderRadius: 18 }}
        title={<Title level={5} style={{ margin: 0 }}>Recent Staff Salary Payments ({salaryHistory.length})</Title>}
      >
        <div className="responsive-table-container">
          <Table
            dataSource={salaryHistory}
            rowKey="_id"
            size="small"
            scroll={{ x: 600 }}
            pagination={{ pageSize: 8 }}
            locale={{ emptyText: <Empty description="No salary payments recorded yet" /> }}
            columns={[
              { title: "Date", dataIndex: "date", width: 120, render: (d) => dayjs(d).format("DD MMM YYYY") },
              { title: "Description", dataIndex: "description", render: (t) => <Text strong>{t}</Text> },
              {
                title: "Source",
                dataIndex: "paymentSource",
                width: 140,
                render: (s) => <Tag color={s === "bank_account" ? "purple" : "green"}>{s === "bank_account" ? "Bank Account" : "Home / Shop Cash"}</Tag>,
              },
              { title: "Amount", dataIndex: "amount", align: "right", width: 120, render: (a) => <Text strong style={{ color: "#10b981" }}>₹{Number(a || 0).toLocaleString("en-IN")}</Text> },
              { title: "Notes", dataIndex: "notes", ellipsis: true },
            ]}
          />
        </div>
      </Card>

      {/* Add/Edit Staff Modal */}
      <Modal
        title={editingStaff ? "Edit Staff Member" : "Add Staff Member"}
        open={staffModalOpen}
        onCancel={() => { setStaffModalOpen(false); setEditingStaff(null); }}
        onOk={handleSaveStaff}
        confirmLoading={submitting}
        okText={editingStaff ? "Update" : "Add"}
        destroyOnClose
      >
        <Form form={staffForm} layout="vertical" style={{ marginTop: 12 }}>
          <Form.Item name="name" label="Full Name" rules={[{ required: true, message: "Enter staff name" }]}>
            <Input placeholder="e.g., Ramesh Das" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="position" label="Role / Position" rules={[{ required: true, message: "Enter role" }]}>
                <Input placeholder="e.g., Karigar, Counter Staff" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="contact" label="Phone Number" rules={[{ required: true, message: "Enter phone number" }]}>
                <Input placeholder="e.g., 9876543210" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="salary" label="Monthly Salary (₹)" rules={[{ required: true, message: "Enter salary" }]}>
            <InputNumber style={{ width: "100%" }} min={0} prefix="₹" placeholder="12000" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Pay Salary Modal */}
      <Modal
        title={payingStaff ? `Pay Salary — ${payingStaff.name}` : "Pay Salary"}
        open={payModalOpen}
        onCancel={() => { setPayModalOpen(false); setPayingStaff(null); }}
        onOk={handlePaySalary}
        confirmLoading={submitting}
        okText="Record Salary"
        okButtonProps={{ style: { background: "#10b981", borderColor: "#10b981" } }}
        destroyOnClose
      >
        <Form form={payForm} layout="vertical" style={{ marginTop: 12 }}>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="date" label="Payment Date" rules={[{ required: true }]}>
                <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="amount" label="Amount (₹)" rules={[{ required: true, message: "Enter amount" }]}>
                <InputNumber style={{ width: "100%" }} min={1} prefix="₹" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="paymentSource" label="Debit From" rules={[{ required: true }]}>
            <Select>
              <Option value="home_cash">💵 Home Cash</Option>
              <Option value="bank_account">🏦 Bank Account</Option>
            </Select>
          </Form.Item>
          <Form.Item name="notes" label="Notes (Optional)">
            <Input.TextArea rows={2} placeholder="e.g., Monthly salary / advance" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default StaffPage;
