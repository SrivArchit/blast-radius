const mongoose = require('mongoose');

const ACTION_ITEM_TEXT_MAX_LENGTH = 300;

const actionItemSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: ACTION_ITEM_TEXT_MAX_LENGTH },
    done: { type: Boolean, default: false },
  },
  { _id: false }
);

// One postmortem per incident (unique index). No owner field (§4): ownership is always
// checked through the incident. generatedAt / updatedAt are set by the service, not by
// Mongoose `timestamps`, which would bump updatedAt on every get-or-create upsert.
const postmortemSchema = new mongoose.Schema({
  incident: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Incident',
    required: true,
    immutable: true,
  },
  summary: { type: String, default: '' },
  rootCause: { type: String, default: '' },
  actionItems: { type: [actionItemSchema], default: [] },
  generatedAt: { type: Date, required: true, immutable: true },
  updatedAt: { type: Date, required: true },
});

// A second postmortem for the same incident raises 11000.
postmortemSchema.index({ incident: 1 }, { unique: true });

const Postmortem = mongoose.model('Postmortem', postmortemSchema);

module.exports = Postmortem;
module.exports.ACTION_ITEM_TEXT_MAX_LENGTH = ACTION_ITEM_TEXT_MAX_LENGTH;
