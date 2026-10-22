import java.sql.*;

/** Seeds a minimal crowdfunding project for isolated HTTP closure only. */
public final class SeedCrowdfundingHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password = args.length >= 5 ? args[4] : "";
        try (Connection c = DriverManager.getConnection(url, args[3], password);
             PreparedStatement p = c.prepareStatement(
                     "INSERT INTO crowdfunding_project(project_no,title,vehicle_id,total_shares,share_price,status,risk_version,description,operator_id) VALUES(?,?,?,?,?,'募集','crowdfunding-risk-v1',?,1)",
                     Statement.RETURN_GENERATED_KEYS)) {
            p.setString(1, "HTTP-CROWD-" + System.currentTimeMillis());
            p.setString(2, "HTTP隔离众筹项目");
            p.setLong(3, 5L);
            p.setInt(4, 100);
            p.setBigDecimal(5, new java.math.BigDecimal("300.00"));
            p.setString(6, "仅用于随机临时库 HTTP 验收的众筹项目");
            p.executeUpdate();
            try (ResultSet keys = p.getGeneratedKeys()) {
                keys.next();
                long projectId = keys.getLong(1);
                try (PreparedStatement income = c.prepareStatement(
                        "INSERT INTO crowdfunding_income_record(income_no,project_id,customer_id,amount,available_amount,withdrawn_amount,pending_withdrawal_amount,income_type,status,description) VALUES(?,?,?,?,?,0.00,0.00,'share_income','recorded','隔离提现幂等收益')")) {
                    income.setString(1, "HTTP-INCOME-" + System.currentTimeMillis());
                    income.setLong(2, projectId);
                    income.setLong(3, 1L);
                    income.setBigDecimal(4, new java.math.BigDecimal("100.00"));
                    income.setBigDecimal(5, new java.math.BigDecimal("100.00"));
                    income.executeUpdate();
                }
                System.out.println("CROWDFUNDING_HTTP_FIXTURE_PASS projectId=" + projectId + " sharePrice=300.00 withdrawalAvailable=100.00");
            }
        }
    }
}
