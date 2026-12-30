const Staff = require("../models/Staff");

const getAllStaff = () => {
  return new Promise(async (resolve, reject) => {
    try {
      const staff = await Staff.find();
      resolve(staff);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

const createStaff = (data) => {
  return new Promise(async (resolve, reject) => {
    try {
      const staff = new Staff(data);
      const newStaff = await staff.save();
      resolve(newStaff);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const updateStaff = (id, data) => {
  return new Promise(async (resolve, reject) => {
    try {
      const updated = await Staff.findByIdAndUpdate(
        id,
        {
          name: data.name,
          position: data.position,
          contact: data.contact,
          payType: data.payType === "daily" ? "daily" : "monthly",
          salary: Number(data.salary) || 0,
        },
        { new: true, runValidators: true }
      );
      if (!updated) return reject({ status: 404, message: "Staff member not found" });
      resolve(updated);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const deleteStaff = (id) => {
  return new Promise(async (resolve, reject) => {
    try {
      const deleted = await Staff.findByIdAndDelete(id);
      if (!deleted) return reject({ status: 404, message: "Staff member not found" });
      resolve(deleted);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

module.exports = { getAllStaff, createStaff, updateStaff, deleteStaff };
