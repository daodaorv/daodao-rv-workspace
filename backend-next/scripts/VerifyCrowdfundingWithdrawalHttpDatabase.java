import java.sql.*;

/** Verifies that a withdrawal idempotency request produced one row and froze income once. */
public final class VerifyCrowdfundingWithdrawalHttpDatabase {
    public static void main(String[] args) throws Exception {
        if (args.length < 5) throw new IllegalArgumentException("usage: host port database user password requestId");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        try (Connection c = DriverManager.getConnection(url, args[3], args[4])) {
            try (PreparedStatement p = c.prepareStatement("SELECT COUNT(*),MIN(id) FROM crowdfunding_income_withdrawal WHERE customer_id=1 AND client_request_id=?")) {
                p.setString(1, args[5]);
                try (ResultSet r = p.executeQuery()) { r.next(); if (r.getInt(1) != 1) throw new IllegalStateException("withdrawal row count=" + r.getInt(1)); }
            }
            try (PreparedStatement p = c.prepareStatement("SELECT available_amount,pending_withdrawal_amount,withdrawn_amount FROM crowdfunding_income_record WHERE customer_id=1 AND income_type='share_income' ORDER BY id DESC LIMIT 1")) {
                try (ResultSet r = p.executeQuery()) { if (!r.next()) throw new IllegalStateException("income row missing");
                    if (r.getBigDecimal(1).compareTo(new java.math.BigDecimal("0.00")) != 0 || r.getBigDecimal(2).compareTo(new java.math.BigDecimal("100.00")) != 0 || r.getBigDecimal(3).compareTo(new java.math.BigDecimal("0.00")) != 0) throw new IllegalStateException("income freeze mismatch");
                }
            }
            System.out.println("CROWDFUNDING_WITHDRAWAL_IDEMPOTENCY_DB_PASS");
        }
    }
}
