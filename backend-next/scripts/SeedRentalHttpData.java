import java.sql.*;

/** Seeds only the isolated HTTP acceptance database, never the development database. */
public final class SeedRentalHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url = "jdbc:mysql://" + args[0] + ":" + args[1] + "/" + args[2]
                + "?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password = args.length >= 5 ? args[4] : "";
        try (Connection c = DriverManager.getConnection(url, args[3], password);
             PreparedStatement p = c.prepareStatement("INSERT INTO customer_profile(user_id,display_name,phone_masked,risk_level) VALUES(1,'HTTP验收客户','***0000','normal') ON DUPLICATE KEY UPDATE display_name=VALUES(display_name),phone_masked=VALUES(phone_masked)")) {
            p.executeUpdate();
            try (PreparedStatement product = c.prepareStatement("INSERT INTO product(product_type,name,status) VALUES('rental','HTTP验收租赁产品','active')", Statement.RETURN_GENERATED_KEYS)) {
                product.executeUpdate();
                try (ResultSet keys = product.getGeneratedKeys()) {
                    keys.next();
                    try (PreparedStatement price = c.prepareStatement("INSERT INTO product_price_version(product_id,amount,status,valid_from) VALUES(?,500.00,'active',NOW(3))")) {
                        price.setLong(1, keys.getLong(1));
                        price.executeUpdate();
                    }
                }
            }
            System.out.println("RENTAL_HTTP_FIXTURE_PASS customerUserId=1");
        }
    }
}
