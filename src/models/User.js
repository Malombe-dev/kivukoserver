import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true },
    country: { type: String, required: true },
    workType: { type: String, required: true },
    payoutMethod: { type: String, required: true },
    payoutDetail: { type: String, required: true }, // encrypted
    consent: {
      policyVersion: String,
      acceptedAt: Date,
      over18: Boolean,
      shareWithClients: { type: Boolean, default: false },
      marketing: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
