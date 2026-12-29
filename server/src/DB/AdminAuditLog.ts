import mongoose, { Schema, Types } from 'mongoose';

export interface IAdminAuditLog {
  adminId: Types.ObjectId;
  adminEmail?: string;
  action: string;
  targetType: 'user' | 'storage' | 'config' | 'session' | 'email';
  targetId?: string;
  details?: Record<string, unknown>;
  createdAt: Date;
}

const AdminAuditLogSchema = new Schema<IAdminAuditLog>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    adminEmail: { type: String },
    action: { type: String, required: true, index: true },
    targetType: {
      type: String,
      enum: ['user', 'storage', 'config', 'session', 'email'],
      required: true,
    },
    targetId: { type: String },
    details: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

AdminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLog = mongoose.model<IAdminAuditLog>('AdminAuditLog', AdminAuditLogSchema);
