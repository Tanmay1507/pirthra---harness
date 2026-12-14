import mongoose, { Schema, Types } from 'mongoose';

export interface IArtifact {
  sessionId: Types.ObjectId;
  label: string;
  mimeType: string;
  rawContent: string;
  compactSummary: string;
  rawTokens: number;
  summaryTokens: number;
  createdAt: Date;
  updatedAt: Date;
}

const ArtifactSchema = new Schema<IArtifact>(
  {
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: 'Session',
      required: true,
      index: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      default: 'text/plain',
    },
    rawContent: {
      type: String,
      required: true,
    },
    compactSummary: {
      type: String,
      required: true,
    },
    rawTokens: {
      type: Number,
      required: true,
    },
    summaryTokens: {
      type: Number,
      required: true,
    },
  },
  { timestamps: true }
);

export const Artifact = mongoose.model<IArtifact>('Artifact', ArtifactSchema);