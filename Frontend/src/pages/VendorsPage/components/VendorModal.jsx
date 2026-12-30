import React, { useEffect, useState, useMemo } from "react";
import { Modal, Form, Input, InputNumber, Select, AutoComplete, Row, Col, Divider, Button } from "antd";

const { Option } = Select;

const VendorModal = ({ visible, item, vendorTypes, onCancel, onOk, loading }) => {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const typeAutoOptions = useMemo(() => {
    const base = (vendorTypes || []).map((v) => ({
      value: v.label,
      rawValue: v.value,
      label: v.label,
    }));
    return base;
  }, [vendorTypes]);

  useEffect(() => {
    if (visible) {
      setSubmitting(false);
      if (item) {
        const matched = (vendorTypes || []).find((v) => v.value === item.type);
        form.setFieldsValue({
          ...item,
          type: matched ? matched.label : (item.type || ""),
          suppliedItems: item.suppliedItems || [],
        });
      } else {
        form.resetFields();
      }
    }
  }, [visible, item, form, vendorTypes]);

  const handleSubmit = async () => {
    if (submitting) return;
    try {
      const values = await form.validateFields();
      const rawType = String(values.type || "").trim();
      const matched = (vendorTypes || []).find(
        (v) => v.label.toLowerCase() === rawType.toLowerCase() || v.value.toLowerCase() === rawType.toLowerCase()
      );
      setSubmitting(true);
      await onOk({
        ...values,
        type: matched ? matched.value : rawType,
      });
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={item ? "Edit Vendor" : "Add New Vendor"}
      open={visible}
      onCancel={onCancel}
      footer={[
        <Button key="cancel" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>,
        <Button
          key="submit"
          type="primary"
          loading={submitting}
          onClick={handleSubmit}
          style={{ backgroundColor: "#4a151b", borderColor: "#4a151b" }}
        >
          {item ? "Update Vendor" : "Add Vendor"}
        </Button>
      ]}
      width={700}
    >
      <Form form={form} layout="vertical">
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="name" label="Vendor Name" rules={[{ required: true }]}>
              <Input placeholder="e.g. Milk Supplier" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="type" label="Vendor Type" rules={[{ required: true, message: "Select or enter vendor type" }]}>
              <AutoComplete
                allowClear
                placeholder="Select, edit, or type vendor type..."
                options={typeAutoOptions}
                filterOption={(input, option) =>
                  String(option?.label || "").toLowerCase().includes(input.toLowerCase())
                }
              />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="contact" label="Contact Number" rules={[{ required: true }]}>
              <Input placeholder="Contact number" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="suppliedItems" label="Supplied Items" rules={[{ required: true }]}>
              <Select mode="tags" placeholder="e.g. Milk, Chenna" tokenSeparators={[","]}>
                {["Milk", "Chenna", "Sugar", "Ghee", "Flour", "Packaging"].map(i => <Option key={i} value={i}>{i}</Option>)}
              </Select>
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="address" label="Address" rules={[{ required: true }]}>
          <Input.TextArea placeholder="Full address" rows={2} />
        </Form.Item>
        <Divider>Supply Details</Divider>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="dailySupply" label="Daily Supply Quantity">
              <InputNumber min={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="monthlySupply" label="Monthly Supply Quantity">
              <InputNumber min={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="rate" label="Rate per Unit (₹)" rules={[{ required: true }]}>
          <InputNumber min={0} style={{ width: "100%" }} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default VendorModal;
