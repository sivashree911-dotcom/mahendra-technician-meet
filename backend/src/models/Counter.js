const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.model('Counter', counterSchema);

async function reserveSequenceRange(name, count) {
  if (count <= 0) return { start: 1, end: 0 };
  const updated = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: count } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return {
    start: updated.seq - count + 1,
    end: updated.seq,
  };
}

module.exports = { Counter, reserveSequenceRange };
