const mongoose = require('mongoose');
const { CRITICALITIES } = require('./Service');

const SEVERITIES = ['SEV1', 'SEV2', 'SEV3'];
const STATUSES = ['open', 'investigating', 'resolved'];
const TIMELINE_TYPES = ['created', 'update', 'status_change', 'resolved'];
const TITLE_MAX_LENGTH = 120;

// One impacted service as it was when the incident was declared. Copied, not referenced,
// so later renames, criticality changes and deletes never change history (§4).
// Each field is immutable too, so editing an element of a saved incident doesn't stick.
const snapshotEntrySchema = new mongoose.Schema(
  {
    serviceId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
    name: { type: String, required: true, immutable: true },
    criticality: { type: String, enum: CRITICALITIES, required: true, immutable: true },
    depth: { type: Number, required: true, immutable: true },
  },
  { _id: false }
);

const timelineEntrySchema = new mongoose.Schema(
  {
    // `type` is Mongoose's reserved key, hence the nested { type: String }.
    type: { type: String, enum: TIMELINE_TYPES, required: true },
    message: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

// immutable: true -> on a saved document, assignments are ignored on save() and the paths
// are stripped from findOneAndUpdate / updateOne. Set once, at creation (C6).
const incidentSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  title: { type: String, required: true, trim: true, maxlength: TITLE_MAX_LENGTH },
  // May point at a deleted service (§5: deleting a service does not modify incidents).
  // Display always uses rootServiceName; never populated.
  rootService: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', default: null },
  rootServiceName: { type: String, required: true, immutable: true },
  // Not in SPEC §4: added in Phase 3 (user-approved) so the severity can be explained.
  rootServiceCriticality: { type: String, enum: CRITICALITIES, required: true, immutable: true },
  // Impacted services only (the root is not in it); [] when nothing depends on the root.
  impactSnapshot: { type: [snapshotEntrySchema], immutable: true },
  severity: { type: String, enum: SEVERITIES, required: true, immutable: true },
  status: { type: String, enum: STATUSES, default: 'open' },
  startedAt: { type: Date, required: true, immutable: true },
  resolvedAt: { type: Date, default: null },
  timeline: { type: [timelineEntrySchema], default: [] },
});

incidentSchema.index({ owner: 1, startedAt: -1 });

const Incident = mongoose.model('Incident', incidentSchema);

module.exports = Incident;
module.exports.SEVERITIES = SEVERITIES;
module.exports.STATUSES = STATUSES;
module.exports.TIMELINE_TYPES = TIMELINE_TYPES;
module.exports.TITLE_MAX_LENGTH = TITLE_MAX_LENGTH;
