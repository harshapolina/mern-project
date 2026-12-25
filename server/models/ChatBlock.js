import mongoose from "mongoose";

export function createChatBlockSchema() {
  const schema = new mongoose.Schema(
    {
      blockerUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
      blockedUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    },
    {
      timestamps: true,
      collection: "chat_blocks",
    }
  );

  schema.index({ blockerUserId: 1, blockedUserId: 1 }, { unique: true });
  schema.index({ blockedUserId: 1 });

  return schema;
}

export function getChatBlockModel(connection) {
  return connection.models.ChatBlock || connection.model("ChatBlock", createChatBlockSchema());
}
