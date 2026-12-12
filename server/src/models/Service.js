const mongoose = require('mongoose');

const CRITICALITIES = ['low', 'medium', 'critical'];
const NAME_MAX_LENGTH = 60;

const serviceSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Also checked by the route; here too, so the service layer and the seed can't bypass it.
    name: { type: String, required: true, trim: true, maxlength: NAME_MAX_LENGTH },
    criticality: { type: String, enum: CRITICALITIES, required: true },
    position: {
      x: { type: Number, default: 0 },
      y: { type: Number, default: 0 },
    },
    // "this service dependsOn those": this one breaks if any of them fails.
    dependsOn: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
  },
  { timestamps: true }
);

// Names are unique per owner. A duplicate raises error 11000 -> 409 CONFLICT.
serviceSchema.index({ owner: 1, name: 1 }, { unique: true });

const Service = mongoose.model('Service', serviceSchema);

module.exports = Service;
module.exports.CRITICALITIES = CRITICALITIES;
module.exports.NAME_MAX_LENGTH = NAME_MAX_LENGTH;
