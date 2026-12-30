import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    amount: Number,
    currency: String,
    apiRef: { type: String, unique: true },
    checkoutId: String,
    checkoutUrl: String,
    invoiceId: String,
    method: { type: String, enum: ["hosted", "stk"], default: "hosted" },
    phone: String,
    status: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
  },
  { timestamps: true }
);

export default mongoose.model("Payment", paymentSchema);